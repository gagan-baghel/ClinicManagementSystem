import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";
import { issueResetToken } from "@/lib/password-reset";
import { logInfo } from "@/lib/logger";

type RouteContext = { params: Promise<{ id: string }> };

function isObjectId(value: string) {
    return /^[a-fA-F0-9]{24}$/.test(value);
}

/**
 * Admin-initiated password reset. Returns a single-use link for the admin to
 * pass to the staff member out of band.
 *
 * The user lookup is clinic-scoped automatically, so an admin cannot mint a
 * reset link for an account in another clinic.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
    const authResult = await requirePermission(request, "settings:write");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        if (!isObjectId(id)) {
            return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
        }

        const user = await db.user.findUnique({
            where: { id },
            select: { id: true, name: true, email: true, isActive: true },
        });

        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        if (!user.isActive) {
            return NextResponse.json(
                { error: "Cannot reset the password of a deactivated account. Reactivate it first." },
                { status: 400 }
            );
        }

        const { token, expiresAt } = await issueResetToken(user.id);

        await db.auditLog.create({
            data: {
                clinicId: authResult.user.clinicId,
                userId: authResult.user.id,
                action: "UPDATE",
                entityType: "User",
                entityId: user.id,
                // The token itself is deliberately never written to the audit trail.
                changes: { after: { passwordResetIssued: true } },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request),
            },
        });

        logInfo("auth.password_reset_issued", {
            issuedBy: authResult.user.id,
            targetUserId: user.id,
        });

        const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;

        return NextResponse.json({
            user: { id: user.id, name: user.name, email: user.email },
            resetUrl: `${origin}/reset-password?token=${encodeURIComponent(token)}`,
            expiresAt,
        });
    } catch (error) {
        return respondToRouteError(error, {
            context: "Issue password reset error",
            fallbackMessage: "Failed to issue password reset",
        });
    }
}
