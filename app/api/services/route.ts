import { NextRequest, NextResponse } from "next/server";
import { serviceService } from "@/services/service-service";
import { requireAnyPermission, requirePermission } from "@/lib/rbac";
import { respondToRouteError } from "@/lib/route-error";

export async function GET(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["services:read", "billing:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { searchParams } = new URL(request.url);
        const activeParam = searchParams.get("active");
        const includeInactive = authResult.user.role === "admin" && activeParam === "all";
        const services = await serviceService.getAll(!includeInactive);
        return NextResponse.json(services);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Get services error",
            fallbackMessage: "Failed to fetch services",
        });
    }
}

export async function POST(request: NextRequest) {
    // Only admins can create services
    const authResult = await requirePermission(request, "services:write");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const body = await request.json();
        const { name, price, active } = body;

        if (!name || price === undefined) {
            return NextResponse.json(
                { error: "Missing required fields: name, price" },
                { status: 400 }
            );
        }

        if (typeof price !== 'number' || price < 0) {
            return NextResponse.json(
                { error: "Price must be a positive number" },
                { status: 400 }
            );
        }

        const service = await serviceService.create({
            name,
            price,
            active: active ?? true,
        });

        return NextResponse.json(service, { status: 201 });
    } catch (error) {
        return respondToRouteError(error, {
            context: "Create service error",
            fallbackMessage: "Failed to create service",
        });
    }
}
