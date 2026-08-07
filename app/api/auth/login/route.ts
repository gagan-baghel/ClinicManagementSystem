import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import * as bcrypt from "bcryptjs";
import { loginUser } from "@/lib/auth";
import { validateRequestBody, getClientIp, getUserAgent } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";
import { loginSchema, type LoginInput } from "@/lib/validation";
import { enterClinic, withoutTenantScope } from "@/lib/tenant-context";
import { consumeRateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
    try {
        // Validate request body
        const validation = await validateRequestBody<LoginInput>(request, loginSchema);
        if (!validation.success) {
            return validation.response;
        }

        const { email, password, expectedRole } = validation.data;
        const normalizedEmail = email.trim().toLowerCase();

        // Throttle per IP *and* per account, so an attacker rotating IPs still
        // cannot grind a single account, and one noisy IP cannot lock out
        // everyone else.
        for (const key of [
            `login:ip:${getClientIp(request)}`,
            `login:email:${normalizedEmail}`,
        ]) {
            const { limited, retryAfterSeconds } = await consumeRateLimit(key, 5, 60_000);
            if (limited) {
                return NextResponse.json(
                    { error: "Too many login attempts. Please try again shortly." },
                    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
                );
            }
        }

        // Email is globally unique and identifies the clinic, so this one
        // lookup necessarily runs before a tenant is known.
        const user = await withoutTenantScope(() =>
            db.user.findUnique({
                where: { email: normalizedEmail }
            })
        );

        if (!user) {
            return NextResponse.json(
                { error: "Invalid email or password" },
                { status: 401 }
            );
        }

        // Check if user is active
        if (!user.isActive) {
            return NextResponse.json(
                { error: "Account is deactivated. Please contact administrator." },
                { status: 403 }
            );
        }

        if (expectedRole && user.role !== expectedRole) {
            const errorMessage =
                expectedRole === "admin"
                    ? "This route accepts admin accounts only. Use the staff login for doctor or front-desk access."
                    : `This sign-in is for ${expectedRole === "receptionist" ? "front desk" : expectedRole} accounts only.`;

            return NextResponse.json(
                { error: errorMessage },
                { status: 403 }
            );
        }

        // Verify password
        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            return NextResponse.json(
                { error: "Invalid email or password" },
                { status: 401 }
            );
        }

        if (!user.clinicId) {
            return NextResponse.json(
                { error: "Account is not assigned to a clinic. Contact your administrator." },
                { status: 403 }
            );
        }

        // Credentials verified — bind the rest of this request to their clinic
        // so the update and audit write below are correctly scoped.
        enterClinic(user.clinicId);

        // Update last login time
        await db.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() }
        });

        // Create audit log
        await db.auditLog.create({
            data: {
                clinicId: user.clinicId,
                userId: user.id,
                action: "LOGIN",
                entityType: "User",
                entityId: user.id,
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request)
            }
        });

        // Create session
        await loginUser({
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            clinicId: user.clinicId
        });

        return NextResponse.json({
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                clinicId: user.clinicId
            }
        });
    } catch (error) {
        return respondToRouteError(error, {
            context: "Login error",
            fallbackMessage: "Internal Server Error",
        });
    }
}
