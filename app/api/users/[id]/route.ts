import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { z } from "zod";
import { ROLE_LIMITS } from "@/config/roles";
import { invalidateUserDirectoryResponseCaches } from "@/lib/route-response-caches";
import { respondToRouteError } from "@/lib/route-error";

const updateUserSchema = z.object({
    isActive: z.boolean().optional(),
    name: z.string().trim().min(2).optional(),
    email: z.string().trim().toLowerCase().email().optional(),
    role: z.enum(["doctor", "receptionist"]).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(
    request: NextRequest,
    { params }: RouteContext
) {
    try {
        // Only admins can update users
        const authResult = await requirePermission(request, "settings:write");
        if (!authResult.authorized) {
            return authResult.response;
        }

        const { id } = await params;

        // Validate request body
        const body = await request.json();
        const validation = updateUserSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                {
                    error: "Validation failed",
                    details: validation.error.errors.map((err) => ({
                        field: err.path.join("."),
                        message: err.message,
                    })),
                },
                { status: 400 }
            );
        }

        const data = validation.data;

        // Check if user exists
        const existingUser = await db.user.findUnique({
            where: { id },
        });

        if (!existingUser) {
            return NextResponse.json(
                { error: "User not found" },
                { status: 404 }
            );
        }

        const clinicIdScope = authResult.user.clinicId;
        if (existingUser.clinicId !== clinicIdScope) {
            return NextResponse.json(
                { error: "Forbidden - Cannot update user from another clinic" },
                { status: 403 }
            );
        }

        if (existingUser.id === authResult.user.id) {
            if (data.isActive === false) {
                return NextResponse.json(
                    { error: "You cannot deactivate your own account" },
                    { status: 400 }
                );
            }
            if (data.role) {
                return NextResponse.json(
                    { error: "You cannot change your own role" },
                    { status: 400 }
                );
            }
        }

        if (existingUser.role === "admin" && data.role) {
            return NextResponse.json(
                { error: "Admin role cannot be changed from this panel" },
                { status: 400 }
            );
        }

        if (data.role && data.role !== existingUser.role) {
            const assignedActiveAppointments = await db.appointment.count({
                where: {
                    doctorId: id,
                    status: {
                        in: ["Scheduled", "Arrived", "InQueue", "InProgress", "OnHold"],
                    },
                },
            });
            if (assignedActiveAppointments > 0) {
                return NextResponse.json(
                    { error: "Cannot change role while active appointments are assigned to this doctor." },
                    { status: 400 }
                );
            }
        }

        if (existingUser.role === "admin" && data.isActive === false) {
            const otherActiveAdmins = await db.user.count({
                where: {
                    role: "admin",
                    clinicId: clinicIdScope,
                    isActive: true,
                    id: { not: id },
                },
            });
            if (otherActiveAdmins === 0) {
                return NextResponse.json(
                    { error: "At least one active admin is required in this clinic" },
                    { status: 400 }
                );
            }
        }

        const nextRole = data.role || existingUser.role;
        const nextIsActive = data.isActive ?? existingUser.isActive;
        if ((nextRole === "doctor" || nextRole === "receptionist") && nextIsActive) {
            const maxAllowed = ROLE_LIMITS[nextRole];
            const activeRoleCount = await db.user.count({
                where: {
                    role: nextRole,
                    clinicId: clinicIdScope,
                    isActive: true,
                    id: { not: id },
                },
            });
            if (typeof maxAllowed === "number" && activeRoleCount >= maxAllowed) {
                return NextResponse.json(
                    { error: `Maximum ${maxAllowed} active ${nextRole}${maxAllowed > 1 ? "s" : ""} allowed for this clinic` },
                    { status: 400 }
                );
            }
        }

        // If email is being updated, check for duplicates
        if (data.email && data.email !== existingUser.email) {
            const emailExists = await db.user.findUnique({
                where: { email: data.email },
            });

            if (emailExists) {
                return NextResponse.json(
                    { error: "Email already in use" },
                    { status: 400 }
                );
            }
        }

        // Update user
        const updatedUser = await db.user.update({
            where: { id },
            data,
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                clinicId: true,
                isActive: true,
                lastLoginAt: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        // Create audit log
        await db.auditLog.create({
            data: {
                clinicId: authResult.user.clinicId,
                userId: authResult.user.id,
                action: "UPDATE",
                entityType: "User",
                entityId: id,
                changes: {
                    before: {
                        isActive: existingUser.isActive,
                        name: existingUser.name,
                        email: existingUser.email,
                        role: existingUser.role,
                    },
                    after: {
                        isActive: updatedUser.isActive,
                        name: updatedUser.name,
                        email: updatedUser.email,
                        role: updatedUser.role,
                    },
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request),
            },
        });

        invalidateUserDirectoryResponseCaches();
        return NextResponse.json({ user: updatedUser });
    } catch (error) {
        return respondToRouteError(error, {
            context: "Error updating user",
            fallbackMessage: "Internal Server Error",
        });
    }
}
