import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { z } from "zod";

const updateUserSchema = z.object({
    isActive: z.boolean().optional(),
    name: z.string().min(2).optional(),
    email: z.string().email().optional(),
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
                userId: authResult.user.id,
                action: "UPDATE",
                entityType: "User",
                entityId: id,
                changes: {
                    before: {
                        isActive: existingUser.isActive,
                        name: existingUser.name,
                        email: existingUser.email,
                    },
                    after: {
                        isActive: updatedUser.isActive,
                        name: updatedUser.name,
                        email: updatedUser.email,
                    },
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request),
            },
        });

        return NextResponse.json({ user: updatedUser });
    } catch (error) {
        console.error("Error updating user:", error);
        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}
