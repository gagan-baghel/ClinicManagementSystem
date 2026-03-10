import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@/services/appointment-service";
import { requireAnyPermission } from "@/lib/rbac";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";
import { isAppointmentStatus } from "@/lib/workflow";
import { invalidateSchedulingResponseCaches } from "@/lib/route-response-caches";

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

        const clinicIdScope = authResult.user.clinicId || "clinic_1";
        if (authResult.user.role !== "doctor") {
            const appointmentClinicId = (appointment as any).doctor?.clinicId || null;
            if (appointmentClinicId && appointmentClinicId !== clinicIdScope) {
                return NextResponse.json(
                    { error: "Appointment not found in your clinic" },
                    { status: 404 }
                );
            }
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
        const { status, date, time, reason, allowNoPrescription, cancellationReason, emergencyOverride } = body;

        const existing = await appointmentService.getById(id);
        if (!existing) {
            return NextResponse.json(
                { error: "Appointment not found" },
                { status: 404 }
            );
        }

        const clinicIdScope = authResult.user.clinicId || "clinic_1";
        if (authResult.user.role !== "doctor") {
            const appointmentClinicId = (existing as any).doctor?.clinicId || null;
            if (appointmentClinicId && appointmentClinicId !== clinicIdScope) {
                return NextResponse.json(
                    { error: "Appointment not found in your clinic" },
                    { status: 404 }
                );
            }
        }

        if (authResult.user.role === "doctor" && existing.doctorId !== authResult.user.id) {
            return NextResponse.json(
                { error: "Doctor can only update appointments assigned to them." },
                { status: 403 }
            );
        }

        const updateData: any = {};
        if (status) updateData.status = status;
        if (date) {
            const parsedDate = new Date(date);
            if (Number.isNaN(parsedDate.getTime())) {
                return NextResponse.json(
                    { error: "Invalid appointment date" },
                    { status: 400 }
                );
            }
            updateData.date = parsedDate;
        }
        if (time) updateData.time = time;
        if (reason && status !== "Cancelled") updateData.reason = reason;

        if (status && (date || time || (reason && status !== "Cancelled"))) {
            return NextResponse.json(
                { error: "Update status separately from schedule/details updates." },
                { status: 400 }
            );
        }

        // If updating status, use the service method that handles timestamps
        const hasStatusOnlyUpdate = Boolean(status && !date && !time && (!reason || status === "Cancelled"));
        if (hasStatusOnlyUpdate) {
            if (!isAppointmentStatus(status)) {
                return NextResponse.json(
                    { error: "Invalid appointment status" },
                    { status: 400 }
                );
            }
            const updated = await appointmentService.updateStatus(id, status, undefined, {
                allowNoPrescription: Boolean(allowNoPrescription),
                transitionReason: status === "Cancelled" ? String(cancellationReason || reason || "").trim() : undefined,
            }, {
                id: authResult.user.id,
                role: authResult.user.role as "admin" | "doctor" | "receptionist",
            });
            invalidateSchedulingResponseCaches();
            publishAppointmentRealtimeEvent("updated", updated.id);
            return NextResponse.json(updated);
        }

        const updated = await appointmentService.update(id, updateData, {
            allowOutsideWorkingHours: Boolean(emergencyOverride),
        });
        invalidateSchedulingResponseCaches();
        publishAppointmentRealtimeEvent("updated", updated.id);
        return NextResponse.json(updated);
    } catch (error: any) {
        console.error("Update appointment error:", error);
        if (error?.code === "P2028") {
            return NextResponse.json(
                { error: "System is busy processing appointment updates. Please retry." },
                { status: 503 }
            );
        }
        if (typeof error?.message === "string") {
            if (error.message.includes("Status changed by another user")) {
                return NextResponse.json(
                    { error: error.message },
                    { status: 409 }
                );
            }
            if (error.message.includes("time slot")) {
                return NextResponse.json(
                    { error: error.message },
                    { status: 409 }
                );
            }
            if (
                error.message.includes("working hours") ||
                error.message.includes("time format") ||
                error.message.includes("minute intervals") ||
                error.message.includes("in the past") ||
                error.message.includes("Emergency override") ||
                error.message.includes("unavailable") ||
                error.message.includes("Invalid appointment status") ||
                error.message.includes("Invalid status transition") ||
                error.message.includes("cannot move appointment") ||
                error.message.includes("Only doctor or admin can start consultation") ||
                error.message.includes("Doctor can only start consultation") ||
                error.message.includes("Start consultation first") ||
                error.message.includes("Cancellation reason is required")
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

        const existing = await appointmentService.getById(id);
        if (!existing) {
            return NextResponse.json(
                { error: "Appointment not found" },
                { status: 404 }
            );
        }

        const clinicIdScope = authResult.user.clinicId || "clinic_1";
        if (authResult.user.role !== "doctor") {
            const appointmentClinicId = (existing as any).doctor?.clinicId || null;
            if (appointmentClinicId && appointmentClinicId !== clinicIdScope) {
                return NextResponse.json(
                    { error: "Appointment not found in your clinic" },
                    { status: 404 }
                );
            }
        }

        if (authResult.user.role === "doctor" && existing.doctorId !== authResult.user.id) {
            return NextResponse.json(
                { error: "Doctor can only cancel appointments assigned to them." },
                { status: 403 }
            );
        }

        const cancelled = await appointmentService.cancel(id, String(reason || ""), {
            id: authResult.user.id,
            role: authResult.user.role as "admin" | "doctor" | "receptionist",
        });
        invalidateSchedulingResponseCaches();
        publishAppointmentRealtimeEvent("updated", cancelled.id);
        return NextResponse.json(cancelled);
    } catch (error: any) {
        console.error("Cancel appointment error:", error);
        if (typeof error?.message === "string") {
            if (
                error.message.includes("Cancellation reason is required") ||
                error.message.includes("cannot move appointment") ||
                error.message.includes("Invalid status transition") ||
                error.message.includes("Appointment not found") ||
                error.message.includes("Doctor can only cancel appointments")
            ) {
                return NextResponse.json(
                    { error: error.message },
                    { status: 400 }
                );
            }
        }
        return NextResponse.json(
            { error: "Failed to cancel appointment" },
            { status: 500 }
        );
    }
}
