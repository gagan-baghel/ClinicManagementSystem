import { NextRequest, NextResponse } from "next/server";
import { logoutUser, getSession } from "@/lib/auth";
import db from "@/lib/db";
import { getClientIp, getUserAgent } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";
import { enterClinic } from "@/lib/tenant-context";

export async function POST(request: NextRequest) {
    try {
        const session = await getSession();

        if (session?.user?.clinicId) {
            enterClinic(session.user.clinicId);

            // Create audit log before logout
            await db.auditLog.create({
                data: {
                    clinicId: session.user.clinicId,
                    userId: session.user.id,
                    action: "LOGOUT",
                    entityType: "User",
                    entityId: session.user.id,
                    ipAddress: getClientIp(request),
                    userAgent: getUserAgent(request)
                }
            });
        }

        await logoutUser();
        return NextResponse.json({ success: true });
    } catch (error) {
        return respondToRouteError(error, {
            context: "Logout error",
            fallbackMessage: "Internal Server Error",
        });
    }
}
