"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { User } from "@/types";
import { useRouter, usePathname } from "next/navigation";
import { ROLE_ROUTES } from "@/config/roles";
import { api, apiClient } from "@/lib/api-client";

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
    loginWithCredentials: (
        email: string,
        password: string,
        expectedRole?: "admin" | "doctor" | "receptionist"
    ) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function toLocalDateYYYYMMDD(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        let cancelled = false;

        // Check for active session on load
        const checkSession = async () => {
            const attempt = async () => {
                try {
                    const res = await api.auth.me();
                    if (res.error || !res.data) {
                        return { data: null, shouldRetry: res.status === 0 || res.status >= 500 };
                    }
                    return { data: res.data as User, shouldRetry: false };
                } catch (error) {
                    if (cancelled) {
                        return { data: null, shouldRetry: false };
                    }
                    return { data: null, shouldRetry: true };
                }
            };
            try {
                let sessionResult = await attempt();
                if (!sessionResult.data && sessionResult.shouldRetry && !cancelled) {
                    sessionResult = await attempt();
                }

                if (cancelled) return;

                if (sessionResult.data) {
                    setUser(sessionResult.data);
                } else {
                    setUser(null);
                }
            } catch (err) {
                if (cancelled) return;
                console.error("Session check failed", err);
                setUser(null);
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        };
        checkSession();

        return () => {
            cancelled = true;
        };
    }, []);

    const loginWithCredentials = async (
        email: string,
        password: string,
        expectedRole?: "admin" | "doctor" | "receptionist"
    ) => {
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15000);
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password, expectedRole }),
                credentials: "include",
                signal: controller.signal,
            });
            clearTimeout(timeout);

            if (res.ok) {
                const data = await res.json();
                apiClient.clearCache();
                setUser(data.user);
                const today = toLocalDateYYYYMMDD(new Date());
                router.prefetch("/dashboard");
                void api.dashboard.getStats().catch(() => null);
                const doctorsWarmup = api.doctors.getAll()
                    .then((response) => {
                        if (response.error || !response.data || !Array.isArray(response.data)) return [];
                        return response.data;
                    })
                    .catch(() => []);

                if (data.user?.role === "doctor") {
                    router.prefetch("/queue");
                    void api.appointments.getAll({ date: today, view: "queue", limit: 80 }).catch(() => null);
                } else {
                    router.prefetch("/appointments");
                    void doctorsWarmup.then((doctors) => {
                        const firstDoctorId = doctors[0]?.id;
                        if (!firstDoctorId) return null;
                        return api.appointments.getAll({
                            date: today,
                            doctorId: firstDoctorId,
                            limit: 80,
                        }).catch(() => null);
                    });
                }
                router.push("/dashboard");
            } else {
                const contentType = res.headers.get("content-type") || "";
                const error = contentType.includes("application/json") ? await res.json() : {};
                if (res.status === 429) {
                    throw new Error(error.error || "Too many attempts. Please wait and try again.");
                }
                if (res.status === 401) {
                    throw new Error(error.error || "Invalid email or password.");
                }
                if (res.status === 403) {
                    throw new Error(error.error || "This account cannot use the selected login route.");
                }
                throw new Error(error.error || "Login failed");
            }
        } catch (error) {
            if ((error as any)?.name === "AbortError") {
                throw new Error("Login request timed out. Please try again.");
            }
            console.error("Login error:", error);
            throw error;
        }
    };

    const logout = async () => {
        try {
            await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
            // Client side clear
            apiClient.clearCache();
            setUser(null);
            router.push("/");
        } catch (error) {
            console.error("Logout error", error);
            apiClient.clearCache();
            setUser(null);
            router.push("/");
        }
    };

    // Protect routes
    useEffect(() => {
        if (isLoading) return;

        const isPublicRoute =
            pathname === "/" ||
            pathname === "/makeadmin" ||
            pathname === "/admin/login" ||
            // Reset links are followed by users who cannot sign in — by
            // definition they arrive unauthenticated.
            pathname === "/reset-password";
        const isAuthRoute = pathname === "/"; // Login page

        if (!user && !isPublicRoute) {
            router.push("/");
            return;
        }

        if (user) {
            if (isAuthRoute) {
                router.push("/dashboard");
                return;
            }

            // A signed-in user following a reset link should still be able to
            // set a new password rather than be bounced to the dashboard.
            if (pathname === "/reset-password") {
                return;
            }

            // Role based access check
            const allowedRoutes = ROLE_ROUTES[user.role] || ["/dashboard"];
            if (pathname !== "/" && pathname !== "/dashboard") {
                const isAllowed = allowedRoutes.some(
                    (route) => pathname === route || pathname.startsWith(`${route}/`)
                );
                if (!isAllowed) router.push("/dashboard");
            }
        }
    }, [user, isLoading, pathname, router]);

    return (
        <AuthContext.Provider value={{ user, isLoading, loginWithCredentials, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
};
