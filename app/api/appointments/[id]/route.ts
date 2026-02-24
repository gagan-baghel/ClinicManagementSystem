import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@/services/appointment-service";
import { requireAnyPermission } from "@/lib/rbac";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requireAnyPermission(request, ["appointments:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const appointment = await appointmentService.getById(id);

        if (!appointment) {
            return NextResponse.json(
                { error: "Appointment not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(appointment);
    } catch (error) {
        console.error("Get appointment error:", error);
        return NextResponse.json(
            { error: "Failed to fetch appointment" },
            { status: 500 }
        );
    }
}

export async function PATCH(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requireAnyPermission(request, ["appointments:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const body = await request.json();
        const { status, date, time, reason, notes, allowNoPrescription } = body;

        const updateData: any = {};
        if (status) updateData.status = status;
        if (date) updateData.date = new Date(date);
        if (time) updateData.time = time;
        if (reason) updateData.reason = reason;

        // If updating status, use the service method that handles timestamps
        if (status && !date && !time && !reason) {
            const updated = await appointmentService.updateStatus(id, status, undefined, {
                allowNoPrescription: Boolean(allowNoPrescription),
            });
            publishAppointmentRealtimeEvent("updated", updated.id);
            return NextResponse.json(updated);
        }

        const updated = await appointmentService.update(id, updateData);
        publishAppointmentRealtimeEvent("updated", updated.id);
        return NextResponse.json(updated);
    } catch (error: any) {
        console.error("Update appointment error:", error);
        if (typeof error?.message === "string") {
            if (
                error.message.includes("time slot") ||
                error.message.includes("working hours") ||
                error.message.includes("time format")
            ) {
                return NextResponse.json(
                    { error: error.message },
                    { status: 400 }
                );
            }
        }
        return NextResponse.json(
            { error: "Failed to update appointment" },
            { status: 500 }
        );
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requireAnyPermission(request, ["appointments:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const body = await request.json().catch(() => ({}));
        const { reason } = body;

        const cancelled = await appointmentService.cancel(id, reason);
        publishAppointmentRealtimeEvent("deleted", cancelled.id);
        return NextResponse.json(cancelled);
    } catch (error) {
        console.error("Cancel appointment error:", error);
        return NextResponse.json(
            { error: "Failed to cancel appointment" },
            { status: 500 }
        );
    }
}
