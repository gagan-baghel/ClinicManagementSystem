import { NextRequest, NextResponse } from "next/server";
import { logoutUser, getSession } from "@/lib/auth";
import db from "@/lib/db";
import { getClientIp, getUserAgent } from "@/lib/rbac";

export async function POST(request: NextRequest) {
    try {
        const session = await getSession();

        if (session && session.user) {
            // Create audit log before logout
            await db.auditLog.create({
                data: {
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
        console.error("Logout error:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
