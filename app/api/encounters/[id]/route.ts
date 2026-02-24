import { NextRequest, NextResponse } from "next/server";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requirePermission(request, "encounters:read");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const encounter = await db.encounter.findUnique({
            where: { id },
            include: {
                patient: true,
                doctor: true,
                appointment: true,
                prescription: {
                    include: {
                        items: true
                    }
                }
            }
        });

        if (!encounter) {
            return NextResponse.json(
                { error: "Encounter not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(encounter);
    } catch (error) {
        console.error("Get encounter error:", error);
        return NextResponse.json(
            { error: "Failed to fetch encounter" },
            { status: 500 }
        );
    }
}

export async function PATCH(
    request: NextRequest,
    { params }: RouteContext
) {
    const authResult = await requirePermission(request, "encounters:write");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const body = await request.json();
        const {
            chiefComplaint,
            vitalSigns,
            examination,
            diagnosis,
            treatment,
            notes,
            status
        } = body;

        // Get the existing encounter for audit log
        const existingEncounter = await db.encounter.findUnique({
            where: { id }
        });

        if (!existingEncounter) {
            return NextResponse.json(
                { error: "Encounter not found" },
                { status: 404 }
            );
        }

        if (authResult.user.role === "doctor" && existingEncounter.doctorId !== authResult.user.id) {
            return NextResponse.json(
                { error: "Doctor can only update their own encounters" },
                { status: 403 }
            );
        }

        if (status && status !== "InProgress" && status !== "Completed") {
            return NextResponse.json(
                { error: "Invalid encounter status" },
                { status: 400 }
            );
        }

        const updateData: Record<string, any> = {};
        if (chiefComplaint !== undefined) updateData.chiefComplaint = chiefComplaint;
        if (vitalSigns !== undefined) updateData.vitalSigns = vitalSigns;
        if (examination !== undefined) updateData.examination = examination;
        if (diagnosis !== undefined) updateData.diagnosis = diagnosis;
        if (treatment !== undefined) updateData.treatment = treatment;
        if (notes !== undefined) updateData.notes = notes;
        if (status !== undefined) updateData.status = status;

        // Update encounter in a transaction
        const encounter = await db.$transaction(async (tx) => {
            const updated = await tx.encounter.update({
                where: { id },
                data: updateData,
                include: {
                    patient: true,
                    doctor: true,
                    appointment: true
                }
            });

            // If encounter is marked as completed, update appointment status
            if (status === "Completed") {
                const currentAppointment = await tx.appointment.findUnique({
                    where: { id: updated.appointmentId },
                    select: { status: true },
                });

                await tx.appointment.update({
                    where: { id: updated.appointmentId },
                    data: {
                        status: "Completed",
                        completedAt: new Date()
                    }
                });

                if (currentAppointment && currentAppointment.status !== "Completed") {
                    await tx.appointmentStatusTransition.create({
                        data: {
                            appointmentId: updated.appointmentId,
                            fromStatus: currentAppointment.status,
                            toStatus: "Completed",
                            reason: "Encounter marked completed",
                            actorId: authResult.user.id,
                            actorRole: authResult.user.role,
                        },
                    });
                }
            }

            return updated;
        });

        // Create audit log
        try {
            await db.auditLog.create({
                data: {
                    userId: authResult.user.id,
                    action: "UPDATE",
                    entityType: "Encounter",
                    entityId: encounter.id,
                    changes: {
                        before: {
                            diagnosis: existingEncounter.diagnosis,
                            status: existingEncounter.status
                        },
                        after: {
                            diagnosis: encounter.diagnosis,
                            status: encounter.status
                        }
                    },
                    ipAddress: getClientIp(request),
                    userAgent: getUserAgent(request)
                }
            });
        } catch (auditError) {
            console.warn("Encounter update audit log failed:", auditError);
        }

        return NextResponse.json(encounter);
    } catch (error) {
        console.error("Update encounter error:", error);
        return NextResponse.json(
            { error: "Failed to update encounter" },
            { status: 500 }
        );
    }
}
