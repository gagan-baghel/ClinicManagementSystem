"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { User } from "@/types";
import { useRouter, usePathname } from "next/navigation";
import { ROLE_ROUTES } from "@/config/roles";

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
    loginWithCredentials: (email: string, password: string) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        // Check for active session on load
        const checkSession = async () => {
            try {
                const res = await fetch("/api/auth/me", { credentials: "include" });
                if (res.ok) {
                    const userData = await res.json();
                    setUser(userData);
                } else {
                    setUser(null);
                }
            } catch (err) {
                console.error("Session check failed", err);
                setUser(null);
            } finally {
                setIsLoading(false);
            }
        };
        checkSession();
    }, []);

    const loginWithCredentials = async (email: string, password: string) => {
        try {
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password }),
                credentials: "include",
            });

            if (res.ok) {
                const data = await res.json();
                setUser(data.user);
                router.push("/dashboard");
            } else {
                const error = await res.json();
                throw new Error(error.error || "Login failed");
            }
        } catch (error) {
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

        const isPublicRoute = pathname === "/" || pathname === "/makeadmin";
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
            const allowedRoutes = ROLE_ROUTES[user.role];
            // Simple check: does the allowed route list contain the base of current path?
            // E.g. /patients/add -> check if /patients is allowed.
            // This logic might need refinement depending on strictness.
            const currentSection = "/" + pathname.split("/")[1];

            // Allow dashboard for everyone if authenticated (roles.ts usually covers this)
            if (currentSection !== "/" && currentSection !== "/dashboard") {
                const isAllowed = allowedRoutes.some(route => route.startsWith(currentSection));
                if (!isAllowed) {
                    router.push("/dashboard");
                }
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
