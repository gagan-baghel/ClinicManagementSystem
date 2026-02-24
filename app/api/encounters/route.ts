import { NextRequest, NextResponse } from "next/server";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";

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
                doctor: true,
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
        console.error("Get encounters error:", error);
        return NextResponse.json(
            { error: "Failed to fetch encounters" },
            { status: 500 }
        );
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
        const encounter = await db.$transaction(async (tx) => {
            // Create the encounter
            const newEncounter = await tx.encounter.create({
                data: {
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
                    doctor: true,
                    appointment: true
                }
            });

            // Update appointment status to InProgress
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

            // Update patient's last visit
            await tx.patient.update({
                where: { id: patientId },
                data: { lastVisit: new Date() }
            });

            return newEncounter;
        });

        // Create audit log
        try {
            await db.auditLog.create({
                data: {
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
        console.error("Create encounter error:", error);
        if (error?.code === "P2002") {
            return NextResponse.json(
                { error: "Encounter already exists for this appointment" },
                { status: 409 }
            );
        }
        return NextResponse.json(
            { error: "Failed to create encounter" },
            { status: 500 }
        );
    }
}
