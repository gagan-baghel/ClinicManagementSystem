import db from "@/lib/db";
import { Encounter, Prisma } from "@prisma/client";

export const encounterService = {
    /**
     * Create a new encounter
     */
    create: async (data: {
        appointmentId: string;
        patientId: string;
        doctorId: string;
        chiefComplaint: string;
        vitalSigns?: any;
        examination?: string;
        diagnosis: string;
        treatment?: string;
        notes?: string;
    }): Promise<Encounter> => {
        return await db.encounter.create({
            data: {
                appointmentId: data.appointmentId,
                patientId: data.patientId,
                doctorId: data.doctorId,
                chiefComplaint: data.chiefComplaint,
                vitalSigns: data.vitalSigns,
                examination: data.examination,
                diagnosis: data.diagnosis,
                treatment: data.treatment,
                notes: data.notes,
                status: "InProgress",
            },
            include: {
                patient: true,
                doctor: true,
                appointment: true,
            },
        });
    },

    /**
     * Get an encounter by ID
     */
    getById: async (id: string): Promise<Encounter | null> => {
        return await db.encounter.findUnique({
            where: { id },
            include: {
                patient: true,
                doctor: true,
                appointment: true,
                prescription: {
                    include: {
                        items: true,
                    },
                },
            },
        });
    },

    /**
     * Get encounter by appointment ID
     */
    getByAppointmentId: async (appointmentId: string): Promise<Encounter | null> => {
        return await db.encounter.findUnique({
            where: { appointmentId },
            include: {
                patient: true,
                doctor: true,
                prescription: {
                    include: {
                        items: true,
                    },
                },
            },
        });
    },

    /**
     * Update an encounter
     */
    update: async (id: string, data: Partial<Encounter>): Promise<Encounter> => {
        return await db.encounter.update({
            where: { id },
            data,
            include: {
                patient: true,
                doctor: true,
                appointment: true,
                prescription: {
                    include: {
                        items: true,
                    },
                },
            },
        });
    },

    /**
     * Complete an encounter (mark as completed and update appointment)
     */
    complete: async (id: string): Promise<Encounter> => {
        return await db.$transaction(async (tx) => {
            // Update encounter status
            const encounter = await tx.encounter.update({
                where: { id },
                data: { status: "Completed" },
                include: {
                    patient: true,
                    doctor: true,
                    appointment: true,
                    prescription: {
                        include: {
                            items: true,
                        },
                    },
                },
            });

            // Update appointment status to Completed
            await tx.appointment.update({
                where: { id: encounter.appointmentId },
                data: {
                    status: "Completed",
                    completedAt: new Date(),
                },
            });

            // Update patient's last visit
            await tx.patient.update({
                where: { id: encounter.patientId },
                data: { lastVisit: new Date() },
            });

            return encounter;
        });
    },

    /**
     * Get all encounters for a patient
     */
    getByPatientId: async (patientId: string, limit: number = 10): Promise<Encounter[]> => {
        return await db.encounter.findMany({
            where: { patientId },
            include: {
                doctor: true,
                appointment: true,
                prescription: {
                    include: {
                        items: true,
                    },
                },
            },
            orderBy: { encounterDate: "desc" },
            take: limit,
        });
    },
};
