import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import * as bcrypt from "bcryptjs";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { validateRequestBody } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";
import { createUserSchema, type CreateUserInput } from "@/lib/validation";
import { ROLE_LIMITS } from "@/config/roles";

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
        const resolvedClinicId = clinicId || authResult.user.clinicId || "clinic_1";

        // Clinic role limits (count active users only)
        if (role === "doctor" || role === "receptionist") {
            const roleCount = await db.user.count({
                where: {
                    role,
                    clinicId: resolvedClinicId,
                    isActive: true,
                },
            });
            const maxAllowed = ROLE_LIMITS[role];
            if (typeof maxAllowed === "number" && roleCount >= maxAllowed) {
                return NextResponse.json(
                    { error: `Maximum ${maxAllowed} active ${role}${maxAllowed > 1 ? "s" : ""} allowed for this clinic` },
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
                clinicId: resolvedClinicId,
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
        }, { status: 201 });
    } catch (error) {
        return respondToRouteError(error, {
            context: "User registration error",
            fallbackMessage: "Internal Server Error",
        });
    }
}
