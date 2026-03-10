import { NextRequest, NextResponse } from "next/server";
import { appointmentService } from "@/services/appointment-service";
import { requireAnyPermission } from "@/lib/rbac";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";
import { isAppointmentStatus } from "@/lib/workflow";
import db from "@/lib/db";
import {
    APPOINTMENT_LIST_RESPONSE_CACHE_TTL_MS,
    appointmentListResponseCache,
    invalidateSchedulingResponseCaches,
} from "@/lib/route-response-caches";
import { withMemoryResponseCache } from "@/lib/server-response-cache";

export async function GET(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["appointments:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { searchParams } = new URL(request.url);
        const status = searchParams.get("status");
        const date = searchParams.get("date");
        const doctorId = searchParams.get("doctorId");
        const view = searchParams.get("view");
        const page = searchParams.get("page");
        const limit = searchParams.get("limit");

        const isObjectId = (value: string) => /^[a-fA-F0-9]{24}$/.test(value);
        const scopedDoctorId = authResult.user.role === "doctor" ? authResult.user.id : undefined;
        const clinicIdScope = authResult.user.clinicId || "clinic_1";

        const filter: any = {};

        if (status) {
            filter.status = status;
        }

        if (date) {
            const targetDate = new Date(date);
            if (Number.isNaN(targetDate.getTime())) {
                return NextResponse.json(
                    { error: "Invalid date format. Use ISO 8601 format (YYYY-MM-DD)" },
                    { status: 400 }
                );
            }
            const nextDay = new Date(targetDate);
            nextDay.setDate(nextDay.getDate() + 1);

            filter.date = {
                gte: targetDate,
                lt: nextDay,
            };
        }

        if (authResult.user.role !== "doctor") {
            filter.doctor = { clinicId: clinicIdScope };
        }

        if (authResult.user.role === "doctor" && scopedDoctorId && isObjectId(scopedDoctorId)) {
            filter.doctorId = scopedDoctorId;
        } else if (doctorId && isObjectId(doctorId)) {
            filter.doctorId = doctorId;
        }

        const pagination = {
            page: page ? parseInt(page) : 1,
            limit: limit ? parseInt(limit) : 50,
        };

        const cacheKey = [
            authResult.user.role,
            authResult.user.id,
            clinicIdScope,
            status || "",
            date || "",
            doctorId || "",
            view || "",
            String(pagination.page),
            String(pagination.limit),
        ].join(":");

        const appointments = await withMemoryResponseCache(
            appointmentListResponseCache,
            cacheKey,
            APPOINTMENT_LIST_RESPONSE_CACHE_TTL_MS,
            async () => {
                if (authResult.user.role === "doctor" && view === "queue") {
                    if (!scopedDoctorId || !isObjectId(scopedDoctorId)) {
                        return [];
                    }
                    const queueDate = date ? new Date(date) : undefined;
                    return appointmentService.getQueueForDoctor(scopedDoctorId, queueDate);
                }

                return appointmentService.getAll(filter, pagination);
            }
        );

        return NextResponse.json(appointments);
    } catch (error) {
        console.error("Get appointments error:", error);
        return NextResponse.json(
            { error: "Failed to fetch appointments" },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["appointments:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const body = await request.json();
        const { patientId, doctorId, date, time, type, reason, priority, emergencyOverride } = body;

        // Basic validation
        if (!patientId || !doctorId || !date || !time || !type) {
            return NextResponse.json(
                { error: "Missing required fields: patientId, doctorId, date, time, type" },
                { status: 400 }
            );
        }

        if (!/^[a-fA-F0-9]{24}$/.test(patientId) || !/^[a-fA-F0-9]{24}$/.test(doctorId)) {
            return NextResponse.json(
                { error: "Invalid patient or doctor ID" },
                { status: 400 }
            );
        }

        if (authResult.user.role === "doctor" && doctorId !== authResult.user.id) {
            return NextResponse.json(
                { error: "Doctor can only create appointments assigned to themselves." },
                { status: 403 }
            );
        }

        const clinicIdScope = authResult.user.clinicId || "clinic_1";
        const selectedDoctor = await db.user.findFirst({
            where: {
                id: doctorId,
                role: "doctor",
                isActive: true,
                clinicId: clinicIdScope,
            },
            select: {
                id: true,
                name: true,
            },
        });

        if (!selectedDoctor) {
            return NextResponse.json(
                { error: "Selected doctor is not available in your clinic." },
                { status: 400 }
            );
        }

        const parsedDate = new Date(date);
        if (Number.isNaN(parsedDate.getTime())) {
            return NextResponse.json(
                { error: "Invalid appointment date" },
                { status: 400 }
            );
        }

        const appointment = await appointmentService.create({
            patient: { connect: { id: patientId } },
            doctor: { connect: { id: doctorId } },
            date: parsedDate,
            time,
            type,
            reason,
            priority: priority || "Normal",
        }, {
            allowOutsideWorkingHours: Boolean(emergencyOverride),
        });

        invalidateSchedulingResponseCaches();
        publishAppointmentRealtimeEvent("created", appointment.id);
        return NextResponse.json(appointment, { status: 201 });
    } catch (error: any) {
        console.error("Create appointment error:", error);

        if (error?.code === "P2025") {
            return NextResponse.json(
                { error: "Selected patient or doctor was not found" },
                { status: 400 }
            );
        }

        if (typeof error?.message === "string") {
            if (
                error.message.includes("time slot") ||
                error.message.includes("already scheduled")
            ) {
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
                error.message.includes("unavailable")
            ) {
                return NextResponse.json(
                    { error: error.message },
                    { status: 400 }
                );
            }
        }

        return NextResponse.json(
            { error: "Failed to create appointment" },
            { status: 500 }
        );
    }
}

export async function PATCH(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["appointments:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const body = await request.json();
        const { id, status, expectedCurrentStatus, allowNoPrescription, reason, cancellationReason } = body;

        if (!id || !status) {
            return NextResponse.json(
                { error: "Missing required fields: id, status" },
                { status: 400 }
            );
        }

        if (!isAppointmentStatus(status)) {
            return NextResponse.json(
                { error: "Invalid appointment status" },
                { status: 400 }
            );
        }

        const updated = await appointmentService.updateStatus(id, status, expectedCurrentStatus, {
            allowNoPrescription: Boolean(allowNoPrescription),
            transitionReason: status === "Cancelled" ? String(cancellationReason || reason || "").trim() : undefined,
        }, {
            id: authResult.user.id,
            role: authResult.user.role as "admin" | "doctor" | "receptionist",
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
                error.message.includes("already has a patient in progress") ||
                error.message.includes("before saving prescription") ||
                error.message.includes("Appointment not found") ||
                error.message.includes("Invalid appointment status") ||
                error.message.includes("Invalid status transition") ||
                error.message.includes("cannot move appointment") ||
                error.message.includes("Doctor can only update appointments") ||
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
