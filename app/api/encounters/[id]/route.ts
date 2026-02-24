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

        // Update encounter in a transaction
        const encounter = await db.$transaction(async (tx) => {
            const updated = await tx.encounter.update({
                where: { id },
                data: {
                    ...(chiefComplaint && { chiefComplaint }),
                    ...(vitalSigns && { vitalSigns }),
                    ...(examination && { examination }),
                    ...(diagnosis && { diagnosis }),
                    ...(treatment && { treatment }),
                    ...(notes && { notes }),
                    ...(status && { status })
                },
                include: {
                    patient: true,
                    doctor: true,
                    appointment: true
                }
            });

            // If encounter is marked as completed, update appointment status
            if (status === "Completed") {
                await tx.appointment.update({
                    where: { id: updated.appointmentId },
                    data: {
                        status: "Completed",
                        completedAt: new Date()
                    }
                });
            }

            return updated;
        });

        // Create audit log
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

        return NextResponse.json(encounter);
    } catch (error) {
        console.error("Update encounter error:", error);
        return NextResponse.json(
            { error: "Failed to update encounter" },
            { status: 500 }
        );
    }
}
