import { NextRequest, NextResponse } from "next/server";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";
import { respondToRouteError } from "@/lib/route-error";

const SAFE_DOCTOR_SELECT = {
    id: true,
    name: true,
    email: true,
    role: true,
    clinicId: true,
    isActive: true,
} as const;

function isWriteConflict(error: unknown) {
    return Boolean(
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: string }).code === "P2034"
    );
}

async function withWriteConflictRetry<T>(operation: () => Promise<T>, retries = 2): Promise<T> {
    for (let attempt = 0; attempt <= retries; attempt += 1) {
        try {
            return await operation();
        } catch (error) {
            if (!isWriteConflict(error) || attempt === retries) {
                throw error;
            }
            await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1)));
        }
    }

    throw new Error("Encounter transaction failed after retries");
}

export async function GET(request: NextRequest) {
    const authResult = await requirePermission(request, "encounters:read");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { searchParams } = new URL(request.url);
        const patientId = searchParams.get("patientId");
        const doctorId = searchParams.get("doctorId");

        const where: any = {};
        if (patientId) where.patientId = patientId;
        if (doctorId) where.doctorId = doctorId;

        const encounters = await db.encounter.findMany({
            where,
            include: {
                patient: true,
                doctor: {
                    select: SAFE_DOCTOR_SELECT,
                },
                appointment: true,
                prescription: {
                    include: {
                        items: true
                    }
                }
            },
            orderBy: { encounterDate: "desc" }
        });

        return NextResponse.json(encounters);
    } catch (error) {
        return respondToRouteError(error, {
            context: "Get encounters error",
            fallbackMessage: "Failed to fetch encounters",
        });
    }
}

export async function POST(request: NextRequest) {
    const authResult = await requirePermission(request, "encounters:write");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const body = await request.json();
        const {
            appointmentId,
            patientId,
            chiefComplaint,
            vitalSigns,
            examination,
            diagnosis,
            treatment,
            notes
        } = body;

        if (!appointmentId || !patientId || !chiefComplaint || !diagnosis) {
            return NextResponse.json(
                { error: "Missing required fields: appointmentId, patientId, chiefComplaint, diagnosis" },
                { status: 400 }
            );
        }

        const appointment = await db.appointment.findUnique({
            where: { id: appointmentId },
            include: { encounter: true },
        });

        if (!appointment) {
            return NextResponse.json(
                { error: "Appointment not found" },
                { status: 404 }
            );
        }

        if (appointment.patientId !== patientId) {
            return NextResponse.json(
                { error: "Patient does not match appointment record" },
                { status: 400 }
            );
        }

        if (authResult.user.role === "doctor" && appointment.doctorId !== authResult.user.id) {
            return NextResponse.json(
                { error: "Doctor can only create encounters for their own appointments" },
                { status: 403 }
            );
        }

        if (appointment.encounter) {
            return NextResponse.json(
                { error: "Encounter already exists for this appointment" },
                { status: 409 }
            );
        }

        if (appointment.status === "Completed" || appointment.status === "Cancelled" || appointment.status === "NoShow") {
            return NextResponse.json(
                { error: `Cannot create encounter for ${appointment.status.toLowerCase()} appointment` },
                { status: 400 }
            );
        }

        // Create encounter in a transaction
        const encounter = await withWriteConflictRetry(() =>
            db.$transaction(async (tx) => {
                const newEncounter = await tx.encounter.create({
                    data: {
                        clinicId: authResult.user.clinicId,
                        appointmentId,
                        patientId,
                        doctorId: appointment.doctorId,
                        chiefComplaint,
                        vitalSigns: vitalSigns || {},
                        examination,
                        diagnosis,
                        treatment,
                        notes,
                        status: "InProgress"
                    },
                    include: {
                        patient: true,
                        doctor: {
                            select: SAFE_DOCTOR_SELECT,
                        },
                        appointment: true
                    }
                });

                await tx.appointment.update({
                    where: { id: appointmentId },
                    data: {
                        status: "InProgress",
                        startedAt: new Date(),
                        checkInTime: appointment.checkInTime || new Date(),
                    }
                });

                if (appointment.status !== "InProgress") {
                    await tx.appointmentStatusTransition.create({
                        data: {
                            appointmentId,
                            fromStatus: appointment.status,
                            toStatus: "InProgress",
                            reason: "Consultation started from encounter",
                            actorId: authResult.user.id,
                            actorRole: authResult.user.role,
                        },
                    });
                }

                await tx.patient.update({
                    where: { id: patientId },
                    data: { lastVisit: new Date() }
                });

                return newEncounter;
            })
        );

        // Create audit log
        try {
            await db.auditLog.create({
                data: {
                    clinicId: authResult.user.clinicId,
                    userId: authResult.user.id,
                    action: "CREATE",
                    entityType: "Encounter",
                    entityId: encounter.id,
                    changes: {
                        after: {
                            chiefComplaint: encounter.chiefComplaint,
                            diagnosis: encounter.diagnosis
                        }
                    },
                    ipAddress: getClientIp(request),
                    userAgent: getUserAgent(request)
                }
            });
        } catch (auditError) {
            console.warn("Encounter audit log failed:", auditError);
        }

        publishAppointmentRealtimeEvent("updated", appointmentId);
        return NextResponse.json(encounter);
    } catch (error: any) {
        return respondToRouteError(error, {
            context: "Create encounter error",
            fallbackMessage: "Failed to create encounter",
            rules: [
                {
                    status: 409,
                    codes: ["P2002"],
                    message: "Encounter already exists for this appointment",
                },
            ],
        });
    }
}
