import db from "@/lib/db";
import { currentClinicId } from "@/lib/tenant-context";
import { AppError } from "@/lib/app-error";
import { Prescription, Prisma } from "@prisma/client";

interface PrescriptionFilter {
    patientId?: string;
    doctorId?: string;
    appointmentId?: string;
    startDate?: Date;
    endDate?: Date;
}

export const prescriptionService = {
    /**
     * Create a new prescription (must be linked to an encounter)
     */
    create: async (data: {
        encounterId: string;
        doctorId: string;
        patientId: string;
        diagnosis: string;
        instructions?: string;
        pharmacyNotes?: string;
        followUpDate?: Date;
        items: { medicine: string; dosage: string; frequency: string; duration: string }[];
    }): Promise<Prescription> => {
        return await db.prescription.create({
            data: {
                clinicId: currentClinicId(),
                encounterId: data.encounterId,
                doctorId: data.doctorId,
                patientId: data.patientId,
                diagnosis: data.diagnosis,
                instructions: data.instructions,
                pharmacyNotes: data.pharmacyNotes,
                followUpDate: data.followUpDate,
                items: {
                    create: data.items,
                },
            },
            include: {
                items: true,
                patient: true,
                encounter: true,
            },
        });
    },

    /**
     * Get all prescriptions with filtering
     */
    getAll: async (filter?: PrescriptionFilter): Promise<Prescription[]> => {
        const where: Prisma.PrescriptionWhereInput = {};

        if (filter?.patientId) {
            where.patientId = filter.patientId;
        }

        if (filter?.doctorId) {
            where.doctorId = filter.doctorId;
        }

        if (filter?.appointmentId) {
            where.encounter = {
                is: {
                    appointmentId: filter.appointmentId,
                },
            };
        }

        if (filter?.startDate || filter?.endDate) {
            where.date = {};
            if (filter.startDate) {
                where.date.gte = filter.startDate;
            }
            if (filter.endDate) {
                where.date.lte = filter.endDate;
            }
        }

        return await db.prescription.findMany({
            where,
            include: {
                items: true,
                patient: true,
                encounter: {
                    include: {
                        appointment: true,
                    },
                },
            },
            orderBy: { date: "desc" },
        });
    },

    /**
     * Get a single prescription by ID
     */
    getById: async (id: string): Promise<Prescription | null> => {
        return await db.prescription.findUnique({
            where: { id },
            include: {
                items: true,
                patient: true,
                encounter: {
                    include: {
                        appointment: true,
                    },
                },
            },
        });
    },

    /**
     * Get prescriptions by patient ID
     */
    getByPatientId: async (patientId: string): Promise<Prescription[]> => {
        return await db.prescription.findMany({
            where: { patientId },
            include: {
                items: true,
                encounter: true,
            },
            orderBy: { date: "desc" },
        });
    },

    /**
     * Get prescriptions by encounter ID
     */
    getByEncounterId: async (encounterId: string): Promise<Prescription | null> => {
        return await db.prescription.findUnique({
            where: { encounterId },
            include: {
                items: true,
                patient: true,
            },
        });
    },

    /**
     * Update prescription and replace medicine items
     */
    update: async (
        id: string,
        data: {
            diagnosis?: string;
            instructions?: string | null;
            pharmacyNotes?: string | null;
            followUpDate?: Date | null;
            chiefComplaint?: string;
            items?: { medicine: string; dosage: string; frequency: string; duration: string }[];
        }
    ): Promise<Prescription> => {
        const existing = await db.prescription.findUnique({
            where: { id },
            include: {
                encounter: true,
            },
        });

        if (!existing) {
            throw new AppError("Prescription not found", 404, "PRESCRIPTION_NOT_FOUND");
        }

        return await db.$transaction(async (tx) => {
            if (Array.isArray(data.items)) {
                await tx.prescriptionItem.deleteMany({
                    where: { prescriptionId: id },
                });
            }

            const updated = await tx.prescription.update({
                where: { id },
                data: {
                    diagnosis: data.diagnosis,
                    instructions: data.instructions,
                    pharmacyNotes: data.pharmacyNotes,
                    followUpDate: data.followUpDate === undefined ? undefined : data.followUpDate,
                    items: Array.isArray(data.items)
                        ? {
                            create: data.items,
                        }
                        : undefined,
                },
            });

            await tx.encounter.update({
                where: { id: existing.encounterId },
                data: {
                    diagnosis: data.diagnosis ?? undefined,
                    chiefComplaint: data.chiefComplaint ?? undefined,
                    notes: data.pharmacyNotes ?? undefined,
                },
            });

            await tx.patient.update({
                where: { id: existing.patientId },
                data: { lastVisit: new Date() },
            });

            return tx.prescription.findUniqueOrThrow({
                where: { id: updated.id },
                include: {
                    items: true,
                    patient: true,
                    encounter: {
                        include: {
                            appointment: true,
                        },
                    },
                },
            });
        });
    },
};
