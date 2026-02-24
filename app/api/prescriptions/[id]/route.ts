import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission } from "@/lib/rbac";
import { prescriptionService } from "@/services/prescription-service";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
    const authResult = await requireAnyPermission(request, ["prescriptions:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const prescription = await prescriptionService.getById(id);

        if (!prescription) {
            return NextResponse.json(
                { error: "Prescription not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(prescription);
    } catch (error) {
        console.error("Get prescription error:", error);
        return NextResponse.json(
            { error: "Failed to fetch prescription" },
            { status: 500 }
        );
    }
}
