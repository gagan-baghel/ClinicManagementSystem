import { NextRequest, NextResponse } from "next/server";
import { prescriptionService } from "@/services/prescription-service";
import { requirePermission, requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";

function isObjectId(value: string | undefined | null) {
    return !!value && /^[a-fA-F0-9]{24}$/.test(value);
}

export async function GET(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["prescriptions:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { searchParams } = new URL(request.url);
        const patientId = searchParams.get("patientId") || undefined;
        const doctorId = searchParams.get("doctorId") || undefined;
        const appointmentId = searchParams.get("appointmentId") || undefined;
        const startDate = searchParams.get("startDate");
        const endDate = searchParams.get("endDate");

        const filter: any = {
            patientId,
            doctorId: authResult.user.role === "doctor" ? authResult.user.id : doctorId,
        };
        if (isObjectId(appointmentId)) {
            filter.appointmentId = appointmentId;
        }

        // Date filtering
        if (startDate) {
            filter.startDate = new Date(startDate);
        }
        if (endDate) {
            filter.endDate = new Date(endDate);
        }

        const prescriptions = await prescriptionService.getAll(filter);
        return NextResponse.json(prescriptions);
    } catch (error) {
        console.error("Get prescriptions error:", error);
        return NextResponse.json(
            { error: "Failed to fetch prescriptions" },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    // Only doctors can create prescriptions
    const authResult = await requirePermission(request, "prescriptions:write");
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        let doctorIdForWrite = authResult.user.id;
        if (!isObjectId(doctorIdForWrite)) {
            const existingDoctor = await db.user.findFirst({
                where: { role: "doctor", isActive: true },
                select: { id: true },
                orderBy: { createdAt: "asc" },
            });
            if (existingDoctor?.id) {
                doctorIdForWrite = existingDoctor.id;
            }
        }

        if (!isObjectId(doctorIdForWrite)) {
            return NextResponse.json(
                { error: "No active doctor account found to attach this prescription." },
                { status: 503 }
            );
        }

        const body = await request.json();
        const {
            encounterId,
            appointmentId,
            patientId,
            diagnosis,
            instructions,
            pharmacyNotes,
            followUpDate,
            chiefComplaint,
            priority,
            time,
            items
        } = body;

        // Validation
        if (!patientId || !diagnosis || !items || !Array.isArray(items)) {
            return NextResponse.json(
                { error: "Missing required fields: patientId, diagnosis, items" },
                { status: 400 }
            );
        }

        if (items.length === 0) {
            return NextResponse.json(
                { error: "Prescription must have at least one medication" },
                { status: 400 }
            );
        }

        const consultService =
            (await db.service.findFirst({
                where: {
                    active: true,
                    name: { contains: "consult", mode: "insensitive" },
                },
                select: { name: true, price: true },
            })) ||
            (await db.service.findFirst({
                where: {
                    active: true,
                    name: { contains: "visit", mode: "insensitive" },
                },
                select: { name: true, price: true },
            }));

        const defaultBillItem = {
            description: consultService?.name ?? "Consultation",
            amount: consultService?.price ?? 500,
        };

        const txResult = await db.$transaction(async (tx) => {
            let resolvedEncounterId: string = encounterId;
            let resolvedAppointmentId: string = appointmentId;

            if (!resolvedEncounterId) {
                if (!resolvedAppointmentId) {
                    const createdAppointment = await tx.appointment.create({
                        data: {
                            patientId,
                            doctorId: doctorIdForWrite,
                            date: new Date(),
                            time: time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                            status: "InProgress",
                            type: "Consultation",
                            reason: chiefComplaint || instructions || "Prescription consultation",
                            priority: priority || "Normal",
                            checkInTime: new Date(),
                        },
                    });
                    resolvedAppointmentId = createdAppointment.id;
                }

                const existingEncounter = await tx.encounter.findUnique({
                    where: { appointmentId: resolvedAppointmentId },
                });

                if (existingEncounter) {
                    resolvedEncounterId = existingEncounter.id;
                } else {
                    const createdEncounter = await tx.encounter.create({
                        data: {
                            appointmentId: resolvedAppointmentId,
                            patientId,
                            doctorId: doctorIdForWrite,
                            chiefComplaint: chiefComplaint || instructions || "Consultation",
                            diagnosis,
                            notes: pharmacyNotes,
                            status: "Completed",
                        },
                    });
                    resolvedEncounterId = createdEncounter.id;
                }
            }

            const existingPrescription = await tx.prescription.findUnique({
                where: { encounterId: resolvedEncounterId },
            });

            if (existingPrescription) {
                throw Object.assign(new Error("Prescription exists"), { code: "DUPLICATE_ENCOUNTER" });
            }

            const createdPrescription = await tx.prescription.create({
                data: {
                    encounterId: resolvedEncounterId,
                    doctorId: doctorIdForWrite,
                    patientId,
                    diagnosis,
                    instructions,
                    pharmacyNotes,
                    followUpDate: followUpDate ? new Date(followUpDate) : undefined,
                    items: {
                        create: items,
                    },
                },
                select: {
                    id: true,
                    diagnosis: true,
                    patientId: true,
                    encounterId: true,
                },
            });

            await tx.encounter.update({
                where: { id: resolvedEncounterId },
                data: { status: "Completed" },
            });

            await tx.appointment.update({
                where: { id: resolvedAppointmentId },
                data: { status: "Completed", completedAt: new Date() },
            });

            const existingBill = await tx.bill.findFirst({
                where: { encounterId: resolvedEncounterId },
            });

            if (!existingBill) {
                await tx.bill.create({
                    data: {
                        patientId,
                        encounterId: resolvedEncounterId,
                        subtotal: defaultBillItem.amount,
                        tax: 0,
                        discount: 0,
                        totalAmount: defaultBillItem.amount,
                        paidAmount: 0,
                        balanceAmount: defaultBillItem.amount,
                        status: "Pending",
                        paymentMethod: "Cash",
                        items: {
                            create: [
                                {
                                    description: defaultBillItem.description,
                                    amount: defaultBillItem.amount,
                                },
                            ],
                        },
                    },
                });
            }

            await tx.patient.update({
                where: { id: patientId },
                data: { lastVisit: new Date() },
            });

            return {
                prescriptionId: createdPrescription.id,
                appointmentId: resolvedAppointmentId,
                encounterId: resolvedEncounterId,
                patientId: createdPrescription.patientId,
                diagnosis: createdPrescription.diagnosis,
            };
        }, {
            timeout: 15000,
            maxWait: 10000,
        });

        const prescription = await db.prescription.findUnique({
            where: { id: txResult.prescriptionId },
            include: {
                items: true,
                patient: true,
                encounter: true,
            },
        });

        if (!prescription) {
            return NextResponse.json(
                { error: "Prescription created but failed to load result" },
                { status: 500 }
            );
        }

        await db.auditLog.create({
            data: {
                userId: authResult.user.id,
                action: "CREATE",
                entityType: "Prescription",
                entityId: txResult.prescriptionId,
                changes: {
                    after: {
                        diagnosis: txResult.diagnosis,
                        patientId: txResult.patientId,
                        encounterId: txResult.encounterId,
                    }
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request),
            },
        });

        if (txResult.appointmentId) {
            publishAppointmentRealtimeEvent("updated", txResult.appointmentId);
        }
        return NextResponse.json(prescription, { status: 201 });
    } catch (error: any) {
        console.error("Create prescription error:", error);

        if (error.code === "DUPLICATE_ENCOUNTER" || (error.code === 'P2002' && error.meta?.target?.includes('encounterId'))) {
            return NextResponse.json(
                { error: "A prescription already exists for this encounter" },
                { status: 409 }
            );
        }

        if (error?.code === "P2028") {
            return NextResponse.json(
                { error: "Request timed out while saving prescription. Please retry." },
                { status: 503 }
            );
        }

        return NextResponse.json(
            { error: "Failed to create prescription" },
            { status: 500 }
        );
    }
}
