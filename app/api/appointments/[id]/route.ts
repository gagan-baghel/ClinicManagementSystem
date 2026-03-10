import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@/services/appointment-service";
import { requireAnyPermission } from "@/lib/rbac";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";
import { respondToRouteError } from "@/lib/route-error";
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
        return respondToRouteError(error, {
            context: "Get appointment error",
            fallbackMessage: "Failed to fetch appointment",
        });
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
        return respondToRouteError(error, {
            context: "Update appointment error",
            fallbackMessage: "Failed to update appointment",
            rules: [
                {
                    status: 503,
                    codes: ["P2028"],
                    message: "System is busy processing appointment updates. Please retry.",
                },
            ],
        });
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
        return respondToRouteError(error, {
            context: "Cancel appointment error",
            fallbackMessage: "Failed to cancel appointment",
        });
    }
}
