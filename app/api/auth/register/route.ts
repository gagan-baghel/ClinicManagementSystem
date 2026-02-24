import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import * as bcrypt from "bcryptjs";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { validateRequestBody } from "@/lib/rbac";
import { createUserSchema, type CreateUserInput } from "@/lib/validation";

export async function POST(request: NextRequest) {
    try {
        // Only admins can create new users
        const authResult = await requirePermission(request, "settings:write");
        if (!authResult.authorized) {
            return authResult.response;
        }

        // Validate request body
        const validation = await validateRequestBody<CreateUserInput>(request, createUserSchema);
        if (!validation.success) {
            return validation.response;
        }

        const { email, password, name, role, clinicId } = validation.data;

        // Platform limits
        if (role === "doctor" || role === "receptionist") {
            const roleCount = await db.user.count({ where: { role } });
            const maxAllowed = role === "doctor" ? 3 : 2;
            if (roleCount >= maxAllowed) {
                return NextResponse.json(
                    { error: `Maximum ${maxAllowed} ${role}${maxAllowed > 1 ? "s" : ""} allowed on this platform` },
                    { status: 400 }
                );
            }
        }

        // Check if email already exists
        const existingUser = await db.user.findUnique({
            where: { email }
        });

        if (existingUser) {
            return NextResponse.json(
                { error: "Email already registered" },
                { status: 400 }
            );
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create user
        const newUser = await db.user.create({
            data: {
                email,
                password: hashedPassword,
                name,
                role,
                clinicId: clinicId || authResult.user.clinicId,
                isActive: true
            }
        });

        // Create audit log
        await db.auditLog.create({
            data: {
                userId: authResult.user.id,
                action: "CREATE",
                entityType: "User",
                entityId: newUser.id,
                changes: {
                    after: {
                        email: newUser.email,
                        name: newUser.name,
                        role: newUser.role
                    }
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request)
            }
        });

        return NextResponse.json({
            user: {
                id: newUser.id,
                name: newUser.name,
                email: newUser.email,
                role: newUser.role,
                clinicId: newUser.clinicId
            }
        });
    } catch (error) {
        console.error("User registration error:", error);
        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}
