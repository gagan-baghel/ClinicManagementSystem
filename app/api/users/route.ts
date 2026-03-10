import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";

export async function GET(request: NextRequest) {
    try {
        // Only admins can view all users
        const authResult = await requirePermission(request, "settings:read");
        if (!authResult.authorized) {
            return authResult.response;
        }

        // Get query parameters for filtering
        const { searchParams } = new URL(request.url);
        const role = searchParams.get("role");
        const status = searchParams.get("status");

        // Build filter
        const clinicIdScope = authResult.user.clinicId || "clinic_1";
        const where: any = {};
        where.clinicId = clinicIdScope;
        if (role && (role === "admin" || role === "doctor" || role === "receptionist")) {
            where.role = role;
        }
        if (status === "active") {
            where.isActive = true;
        } else if (status === "inactive") {
            where.isActive = false;
        }

        // Fetch users (exclude password)
        const users = await db.user.findMany({
            where,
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
            orderBy: {
                createdAt: "desc",
            },
        });

        return NextResponse.json({ users });
    } catch (error) {
        return respondToRouteError(error, {
            context: "Error fetching users",
            fallbackMessage: "Internal Server Error",
        });
    }
}
