import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission } from "@/lib/rbac";
import db from "@/lib/db";
import {
    DOCTOR_DIRECTORY_RESPONSE_CACHE_TTL_MS,
    doctorDirectoryResponseCache,
} from "@/lib/route-response-caches";
import { respondToRouteError } from "@/lib/route-error";
import { withMemoryResponseCache } from "@/lib/server-response-cache";

export async function GET(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["appointments:read", "appointments:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const clinicIdScope = authResult.user.clinicId || "clinic_1";
        const doctors = await withMemoryResponseCache(
            doctorDirectoryResponseCache,
            clinicIdScope,
            DOCTOR_DIRECTORY_RESPONSE_CACHE_TTL_MS,
            () => db.user.findMany({
                where: {
                    role: "doctor",
                    isActive: true,
                    clinicId: clinicIdScope,
                },
                select: {
                    id: true,
                    name: true,
                    email: true,
                },
                orderBy: {
                    name: "asc",
                },
            })
        );

        return NextResponse.json(doctors);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Get doctors error",
            fallbackMessage: "Failed to fetch doctors",
        });
    }
}
