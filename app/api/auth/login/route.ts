import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import * as bcrypt from "bcryptjs";
import { loginUser } from "@/lib/auth";
import { validateRequestBody, getClientIp, getUserAgent } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";
import { loginSchema, type LoginInput } from "@/lib/validation";

export async function POST(request: NextRequest) {
    try {
        // Validate request body
        const validation = await validateRequestBody<LoginInput>(request, loginSchema);
        if (!validation.success) {
            return validation.response;
        }

        const { email, password, expectedRole } = validation.data;
        const normalizedEmail = email.trim().toLowerCase();

        // Find user by email
        const user = await db.user.findUnique({
            where: { email: normalizedEmail }
        });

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

        // Update last login time
        await db.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() }
        });

        // Create audit log
        await db.auditLog.create({
            data: {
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
