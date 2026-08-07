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
import { respondToRouteError } from "@/lib/route-error";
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
        const clinicIdScope = authResult.user.clinicId;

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
        return respondToRouteError(error, {
            context: "Get appointments error",
            fallbackMessage: "Failed to fetch appointments",
        });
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

        const clinicIdScope = authResult.user.clinicId;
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
            clinicId: authResult.user.clinicId,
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
        return respondToRouteError(error, {
            context: "Create appointment error",
            fallbackMessage: "Failed to create appointment",
            rules: [
                {
                    status: 400,
                    codes: ["P2025"],
                    message: "Selected patient or doctor was not found",
                },
            ],
        });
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
