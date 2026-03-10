import { NextRequest, NextResponse } from "next/server";
import { serviceService } from "@/services/service-service";
import { requirePermission } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requirePermission(request, "services:write");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const body = await request.json();
        const { name, price, active } = body;

        const updateData: any = {};
        if (name !== undefined) updateData.name = name;
        if (price !== undefined) {
            if (typeof price !== 'number' || price < 0) {
                return NextResponse.json(
                    { error: "Price must be a positive number" },
                    { status: 400 }
                );
            }
            updateData.price = price;
        }
        if (active !== undefined) updateData.active = active;

        const service = await serviceService.update(id, updateData);
        return NextResponse.json(service);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Update service error",
            fallbackMessage: "Failed to update service",
        });
    }
}
