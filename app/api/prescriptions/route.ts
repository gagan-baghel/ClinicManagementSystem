import { NextRequest, NextResponse } from "next/server";
import { prescriptionService } from "@/services/prescription-service";
import { requirePermission, requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { publishAppointmentRealtimeEvent } from "@/lib/realtime";
import { respondToRouteError } from "@/lib/route-error";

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
        return respondToRouteError(error, {
            context: "Get prescriptions error",
            fallbackMessage: "Failed to fetch prescriptions",
        });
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
        if (!encounterId && !appointmentId) {
            return NextResponse.json(
                { error: "Provide encounterId or appointmentId to attach prescription." },
                { status: 400 }
            );
        }

        if (items.length === 0) {
            return NextResponse.json(
                { error: "Prescription must have at least one medication" },
                { status: 400 }
            );
        }

        const txResult = await db.$transaction(async (tx) => {
            let resolvedEncounterId: string = encounterId;
            let resolvedAppointmentId: string = appointmentId;

            if (resolvedEncounterId) {
                const existingEncounter = await tx.encounter.findUnique({
                    where: { id: resolvedEncounterId },
                    include: {
                        appointment: true,
                    },
                });

                if (!existingEncounter) {
                    throw Object.assign(new Error("Encounter not found"), { code: "ENCOUNTER_NOT_FOUND" });
                }

                if (existingEncounter.patientId !== patientId) {
                    throw Object.assign(new Error("Patient does not match encounter"), { code: "PATIENT_MISMATCH" });
                }

                if (existingEncounter.doctorId !== doctorIdForWrite) {
                    throw Object.assign(new Error("Doctor can only prescribe for assigned encounter"), { code: "FORBIDDEN_ENCOUNTER" });
                }

                resolvedAppointmentId = existingEncounter.appointmentId;
            } else if (resolvedAppointmentId) {
                const appointment = await tx.appointment.findUnique({
                    where: { id: resolvedAppointmentId },
                });
                if (!appointment) {
                    throw Object.assign(new Error("Appointment not found"), { code: "APPOINTMENT_NOT_FOUND" });
                }
                if (appointment.patientId !== patientId) {
                    throw Object.assign(new Error("Patient does not match appointment"), { code: "PATIENT_MISMATCH" });
                }
                if (appointment.doctorId !== doctorIdForWrite) {
                    throw Object.assign(new Error("Doctor can only prescribe for assigned appointment"), { code: "FORBIDDEN_APPOINTMENT" });
                }

                const existingEncounter = await tx.encounter.findUnique({
                    where: { appointmentId: resolvedAppointmentId },
                });
                if (existingEncounter) {
                    resolvedEncounterId = existingEncounter.id;
                } else {
                    const createdEncounter = await tx.encounter.create({
                        data: {
                            clinicId: authResult.user.clinicId,
                            appointmentId: resolvedAppointmentId,
                            patientId,
                            doctorId: doctorIdForWrite,
                            chiefComplaint: chiefComplaint || instructions || "Consultation",
                            diagnosis: diagnosis || "Under evaluation",
                            notes: pharmacyNotes,
                            status: "InProgress",
                        },
                    });
                    resolvedEncounterId = createdEncounter.id;
                }
            }

            if (!resolvedEncounterId) {
                throw Object.assign(new Error("Encounter resolution failed"), { code: "ENCOUNTER_NOT_FOUND" });
            }

            const existingPrescription = await tx.prescription.findUnique({
                where: { encounterId: resolvedEncounterId },
            });

            if (existingPrescription) {
                throw Object.assign(new Error("Prescription exists"), { code: "DUPLICATE_ENCOUNTER" });
            }

            const createdPrescription = await tx.prescription.create({
                data: {
                    clinicId: authResult.user.clinicId,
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
                data: {
                    diagnosis,
                    notes: pharmacyNotes || undefined,
                    status: "InProgress",
                },
            });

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
                clinicId: authResult.user.clinicId,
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
        return respondToRouteError(error, {
            context: "Create prescription error",
            fallbackMessage: "Failed to create prescription",
            rules: [
                {
                    status: 409,
                    codes: ["DUPLICATE_ENCOUNTER"],
                    message: "A prescription already exists for this encounter",
                },
                {
                    status: 409,
                    codes: ["P2002"],
                    includes: ["encounterId"],
                    message: "A prescription already exists for this encounter",
                },
                {
                    status: 400,
                    codes: [
                        "ENCOUNTER_NOT_FOUND",
                        "APPOINTMENT_NOT_FOUND",
                        "PATIENT_MISMATCH",
                        "FORBIDDEN_ENCOUNTER",
                        "FORBIDDEN_APPOINTMENT",
                    ],
                },
                {
                    status: 503,
                    codes: ["P2028"],
                    message: "Request timed out while saving prescription. Please retry.",
                },
            ],
        });
    }
}
