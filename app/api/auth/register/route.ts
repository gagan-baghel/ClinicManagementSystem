import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import * as bcrypt from "bcryptjs";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { validateRequestBody } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";
import { createUserSchema, type CreateUserInput } from "@/lib/validation";
import { ROLE_LIMITS } from "@/config/roles";
import { withoutTenantScope } from "@/lib/tenant-context";
import { consumeRateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
    try {
        // Only admins can create new users
        const authResult = await requirePermission(request, "settings:write");
        if (!authResult.authorized) {
            return authResult.response;
        }

        // Middleware used to throttle this endpoint, but that limiter was
        // in-memory and edge-only; the durable equivalent lives here.
        const throttle = await consumeRateLimit(
            `register:${authResult.user.id}`,
            10,
            60_000
        );
        if (throttle.limited) {
            return NextResponse.json(
                { error: "Too many accounts created. Please wait a moment." },
                { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
            );
        }

        // Validate request body
        const validation = await validateRequestBody<CreateUserInput>(request, createUserSchema);
        if (!validation.success) {
            return validation.response;
        }

        const { email, password, name, role } = validation.data;
        // The new user always lands in the caller's clinic. Previously a
        // body-supplied clinicId was trusted, which let an admin of one clinic
        // create accounts inside another.
        const resolvedClinicId = authResult.user.clinicId;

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

        // Email is unique across all clinics, so this check must not be
        // clinic-scoped — otherwise the insert would fail later with a raw
        // constraint error instead of this friendly message.
        const existingUser = await withoutTenantScope(() =>
            db.user.findUnique({
                where: { email }
            })
        );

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
                clinicId: authResult.user.clinicId,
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
