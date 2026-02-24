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

        // Create encounter in a transaction
        const encounter = await db.$transaction(async (tx) => {
            // Create the encounter
            const newEncounter = await tx.encounter.create({
                data: {
                    appointmentId,
                    patientId,
                    doctorId: authResult.user.id,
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
                data: { status: "InProgress" }
            });

            // Update patient's last visit
            await tx.patient.update({
                where: { id: patientId },
                data: { lastVisit: new Date() }
            });

            return newEncounter;
        });

        // Create audit log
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

        publishAppointmentRealtimeEvent("updated", appointmentId);
        return NextResponse.json(encounter);
    } catch (error) {
        console.error("Create encounter error:", error);
        return NextResponse.json(
            { error: "Failed to create encounter" },
            { status: 500 }
        );
    }
}
