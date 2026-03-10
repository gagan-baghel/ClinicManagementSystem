"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { User } from "@/types";
import { useRouter, usePathname } from "next/navigation";
import { ROLE_ROUTES } from "@/config/roles";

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
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 8000);
                try {
                    const res = await fetch("/api/auth/me", { credentials: "include", signal: controller.signal });
                    if (!res.ok) return null;
                    return await res.json();
                } catch (error) {
                    if (cancelled || (error as Error)?.name === "AbortError") {
                        return null;
                    }
                    throw error;
                } finally {
                    clearTimeout(timeout);
                }
            };
            try {
                let userData = await attempt();
                if (!userData) {
                    await new Promise((resolve) => setTimeout(resolve, 400));
                    if (cancelled) return;
                    userData = await attempt();
                }

                if (cancelled) return;

                if (userData) {
                    setUser(userData);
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
                setUser(data.user);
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
            setUser(null);
            router.push("/");
        } catch (error) {
            console.error("Logout error", error);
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
            pathname === "/admin/login";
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
