import { NextRequest, NextResponse } from "next/server";
import * as bcrypt from "bcryptjs";
import { z } from "zod";
import db from "@/lib/db";
import { respondToRouteError } from "@/lib/route-error";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/rbac";
import { withoutTenantScope } from "@/lib/tenant-context";
import { consumeResetToken, findValidResetToken } from "@/lib/password-reset";
import { logInfo } from "@/lib/logger";

const confirmSchema = z.object({
    token: z.string().min(1, "Reset token is required"),
    newPassword: z
        .string()
        .min(8, "Password must be at least 8 characters")
        .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
        .regex(/[a-z]/, "Password must contain at least one lowercase letter")
        .regex(/[0-9]/, "Password must contain at least one number"),
});

export async function POST(request: NextRequest) {
    try {
        // Unauthenticated endpoint — throttle to stop token guessing.
        const throttle = await consumeRateLimit(
            `password-reset-confirm:${getClientIp(request)}`,
            10,
            60_000
        );
        if (throttle.limited) {
            return NextResponse.json(
                { error: "Too many attempts. Please try again shortly." },
                { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
            );
        }

        const parsed = confirmSchema.safeParse(await request.json());
        if (!parsed.success) {
            return NextResponse.json(
                {
                    error: "Validation failed",
                    details: parsed.error.issues.map((issue) => ({
                        field: issue.path.join("."),
                        message: issue.message,
                    })),
                },
                { status: 400 }
            );
        }

        const { token, newPassword } = parsed.data;
        const lookup = await findValidResetToken(token);

        if (!lookup.valid) {
            return NextResponse.json(
                { error: "This reset link is invalid or has expired. Ask an admin for a new one." },
                { status: 400 }
            );
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // passwordChangedAt invalidates every session issued before now — see
        // requireAuth — so a reset actually evicts an attacker who already holds
        // a valid cookie.
        await withoutTenantScope(() =>
            db.user.update({
                where: { id: lookup.userId },
                data: { password: hashedPassword, passwordChangedAt: new Date() },
            })
        );

        await consumeResetToken(lookup.tokenId);

        logInfo("auth.password_reset_completed", { userId: lookup.userId });

        return NextResponse.json({ success: true });
    } catch (error) {
        return respondToRouteError(error, {
            context: "Password reset confirm error",
            fallbackMessage: "Failed to reset password",
        });
    }
}
