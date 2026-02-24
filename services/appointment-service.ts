import db from "@/lib/db";
import { Appointment, Prisma } from "@prisma/client";

interface PaginationOptions {
    page?: number;
    limit?: number;
}

interface AppointmentFilter {
    status?: string | { in: string[] };
    doctorId?: string;
    patientId?: string;
    date?: {
        gte?: Date;
        lt?: Date;
    };
}

const CLINIC_OPEN_MINUTES = 9 * 60;   // 09:00
const CLINIC_CLOSE_MINUTES = 18 * 60; // 18:00
const SLOT_MINUTES = 30;

function parseTimeToMinutes(raw: string): number | null {
    if (!raw) return null;
    const value = raw.trim().toLowerCase();

    // 24h format: HH:mm
    const hhmm = value.match(/^(\d{1,2}):(\d{2})$/);
    if (hhmm) {
        const h = parseInt(hhmm[1], 10);
        const m = parseInt(hhmm[2], 10);
        if (h >= 0 && h < 24 && m >= 0 && m < 60) return h * 60 + m;
        return null;
    }

    // 12h format: HH:mm am/pm
    const ampm = value.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/);
    if (ampm) {
        let h = parseInt(ampm[1], 10);
        const m = parseInt(ampm[2], 10);
        const suffix = ampm[3];
        if (h < 1 || h > 12 || m < 0 || m > 59) return null;
        if (suffix === "pm" && h !== 12) h += 12;
        if (suffix === "am" && h === 12) h = 0;
        return h * 60 + m;
    }

    return null;
}

function isWithinClinicHours(minutes: number): boolean {
    return minutes >= CLINIC_OPEN_MINUTES && minutes < CLINIC_CLOSE_MINUTES;
}

export const appointmentService = {
    /**
     * Get all appointments with optional filtering and pagination
     */
    getAll: async (
        filter?: AppointmentFilter,
        pagination?: PaginationOptions
    ): Promise<Appointment[]> => {
        const { page = 1, limit = 50 } = pagination || {};
        const skip = (page - 1) * limit;

        return await db.appointment.findMany({
            where: filter,
            include: {
                patient: true,
            },
            orderBy: { date: "asc" },
            skip,
            take: limit,
        });
    },

    /**
     * Get a single appointment by ID
     */
    getById: async (id: string): Promise<Appointment | null> => {
        return await db.appointment.findUnique({
            where: { id },
            include: {
                patient: true,
                encounter: {
                    include: {
                        prescription: {
                            include: {
                                items: true,
                            },
                        },
                    },
                },
            },
        });
    },

    /**
     * Get appointment statistics
     */
    getStats: async () => {
        const [total, scheduled, completed, cancelled] = await Promise.all([
            db.appointment.count(),
            db.appointment.count({ where: { status: "Scheduled" } }),
            db.appointment.count({ where: { status: "Completed" } }),
            db.appointment.count({ where: { status: "Cancelled" } }),
        ]);

        return { total, scheduled, completed, cancelled };
    },

    /**
     * Create a new appointment
     */
    create: async (data: Omit<Prisma.AppointmentCreateInput, "status">): Promise<Appointment> => {
        const doctorId = data.doctor?.connect?.id;
        const appointmentDate = data.date as Date;
        const appointmentTime = data.time as string;

        if (!doctorId) {
            throw new Error("Doctor ID is required");
        }

        const requestedMinutes = parseTimeToMinutes(appointmentTime);
        if (requestedMinutes === null) {
            throw new Error("Invalid appointment time format");
        }

        if (!isWithinClinicHours(requestedMinutes)) {
            throw new Error("Appointment is outside clinic working hours (09:00-18:00)");
        }

        const dayStart = new Date(appointmentDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dayStart);
        dayEnd.setDate(dayEnd.getDate() + 1);

        const sameDayAppointments = await db.appointment.findMany({
            where: {
                doctorId,
                date: { gte: dayStart, lt: dayEnd },
                status: { not: "Cancelled" },
            },
            select: {
                id: true,
                time: true,
            },
        });

        const hasConflict = sameDayAppointments.some((apt) => {
            const existingMinutes = parseTimeToMinutes(apt.time);
            return existingMinutes !== null && Math.abs(existingMinutes - requestedMinutes) < SLOT_MINUTES;
        });

        if (hasConflict) {
            throw new Error("Doctor already has an appointment in this time slot");
        }

        const patientId = data.patient?.connect?.id;
        if (patientId) {
            const duplicate = await db.appointment.findFirst({
                where: {
                    patientId,
                    doctorId,
                    date: { gte: dayStart, lt: dayEnd },
                    time: appointmentTime,
                    status: { not: "Cancelled" },
                },
                select: { id: true },
            });
            if (duplicate) {
                throw new Error("This patient is already scheduled with this doctor at the same date and time");
            }
        }

        return await db.appointment.create({
            data: {
                ...data,
                status: "Scheduled",
            },
            include: {
                patient: true,
            },
        });
    },

    /**
     * Update an appointment
     */
    update: async (id: string, data: Partial<Appointment>): Promise<Appointment> => {
        if (data.time || data.date || data.doctorId) {
            const existing = await db.appointment.findUnique({
                where: { id },
                select: {
                    id: true,
                    doctorId: true,
                    date: true,
                    time: true,
                    status: true,
                },
            });

            if (!existing) {
                throw new Error("Appointment not found");
            }

            const nextDoctorId = data.doctorId || existing.doctorId;
            const nextDate = data.date ? new Date(data.date as any) : existing.date;
            const nextTime = data.time || existing.time;

            const nextMinutes = parseTimeToMinutes(nextTime);
            if (nextMinutes === null) {
                throw new Error("Invalid appointment time format");
            }

            if (!isWithinClinicHours(nextMinutes)) {
                throw new Error("Appointment is outside clinic working hours (09:00-18:00)");
            }

            const dayStart = new Date(nextDate);
            dayStart.setHours(0, 0, 0, 0);
            const dayEnd = new Date(dayStart);
            dayEnd.setDate(dayEnd.getDate() + 1);

            const sameDayAppointments = await db.appointment.findMany({
                where: {
                    doctorId: nextDoctorId,
                    date: { gte: dayStart, lt: dayEnd },
                    status: { not: "Cancelled" },
                    id: { not: id },
                },
                select: {
                    id: true,
                    time: true,
                },
            });

            const hasConflict = sameDayAppointments.some((apt) => {
                const existingMinutes = parseTimeToMinutes(apt.time);
                return existingMinutes !== null && Math.abs(existingMinutes - nextMinutes) < SLOT_MINUTES;
            });

            if (hasConflict) {
                throw new Error("Doctor already has an appointment in this time slot");
            }
        }

        return await db.appointment.update({
            where: { id },
            data,
            include: {
                patient: true,
            },
        });
    },

    /**
     * Update appointment status
     */
    updateStatus: async (
        id: string,
        status: string,
        expectedCurrentStatus?: string,
        options?: { allowNoPrescription?: boolean }
    ): Promise<Appointment> => {
        const existing = await db.appointment.findUnique({
            where: { id },
            include: {
                encounter: {
                    include: {
                        prescription: true,
                    },
                },
            },
        });

        if (!existing) {
            throw new Error("Appointment not found");
        }

        if (expectedCurrentStatus && existing.status !== expectedCurrentStatus) {
            throw new Error(`Status changed by another user. Current status is ${existing.status}. Please refresh.`);
        }

        if (status === "InProgress") {
            const alreadyInProgress = await db.appointment.findFirst({
                where: {
                    doctorId: existing.doctorId,
                    status: "InProgress",
                    id: { not: id },
                },
                select: { id: true },
            });

            if (alreadyInProgress) {
                throw new Error("Doctor already has a patient in progress. Complete current diagnosis before sending next patient.");
            }
        }

        if (status === "Completed") {
            if (!existing.encounter?.prescription && !options?.allowNoPrescription) {
                throw new Error("Cannot mark diagnosis complete before saving prescription.");
            }
        }

        const updateData: any = { status };

        // Set timestamps based on status
        if (status === "InQueue") {
            updateData.checkInTime = new Date();
        } else if (status === "Arrived") {
            updateData.checkInTime = new Date();
        } else if (status === "Completed") {
            updateData.completedAt = new Date();
        } else if (status === "Cancelled") {
            updateData.cancelledAt = new Date();
        }

        if (status === "Completed") {
            const completedAt = updateData.completedAt || new Date();

            return await db.$transaction(async (tx) => {
                let encounterId = existing.encounter?.id;

                if (encounterId) {
                    await tx.encounter.update({
                        where: { id: encounterId },
                        data: {
                            status: "Completed",
                        },
                    });
                } else {
                    const createdEncounter = await tx.encounter.create({
                        data: {
                            appointmentId: existing.id,
                            patientId: existing.patientId,
                            doctorId: existing.doctorId,
                            chiefComplaint: existing.reason || "Consultation",
                            diagnosis: existing.reason || "Consultation completed",
                            notes: options?.allowNoPrescription ? "Completed without prescription." : undefined,
                            status: "Completed",
                        },
                        select: { id: true },
                    });
                    encounterId = createdEncounter.id;
                }

                if (encounterId) {
                    const existingBill = await tx.bill.findFirst({
                        where: { encounterId },
                        select: { id: true },
                    });

                    if (!existingBill) {
                        const consultService =
                            (await tx.service.findFirst({
                                where: {
                                    active: true,
                                    name: { contains: "consult", mode: "insensitive" },
                                },
                                select: { name: true, price: true },
                            })) ||
                            (await tx.service.findFirst({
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

                        await tx.bill.create({
                            data: {
                                patientId: existing.patientId,
                                encounterId,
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
                }

                return await tx.appointment.update({
                    where: { id },
                    data: {
                        ...updateData,
                        completedAt,
                    },
                    include: {
                        patient: true,
                    },
                });
            });
        }

        return await db.appointment.update({
            where: { id },
            data: updateData,
            include: {
                patient: true,
            },
        });
    },

    /**
     * Cancel an appointment
     */
    cancel: async (id: string, reason?: string): Promise<Appointment> => {
        return await db.appointment.update({
            where: { id },
            data: {
                status: "Cancelled",
                cancelledAt: new Date(),
                cancellationReason: reason,
            },
        });
    },

    /**
     * Get today's queue for a doctor
     */
    getQueueForDoctor: async (doctorId: string): Promise<Appointment[]> => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const queue = await db.appointment.findMany({
            where: {
                doctorId,
                date: {
                    gte: today,
                    lt: tomorrow,
                },
                status: {
                    in: ["Scheduled", "Arrived", "InQueue", "InProgress"],
                },
            },
            include: {
                patient: true,
            },
            orderBy: [{ checkInTime: "asc" }, { time: "asc" }],
        });

        const weight = (status: string) => {
            if (status === "InProgress") return 0;
            if (status === "InQueue") return 1;
            if (status === "Arrived") return 2;
            return 3;
        };

        return queue.sort((a, b) => {
            const wA = weight(a.status);
            const wB = weight(b.status);
            if (wA !== wB) return wA - wB;
            const aTime = a.checkInTime ? new Date(a.checkInTime).getTime() : new Date(a.date).getTime();
            const bTime = b.checkInTime ? new Date(b.checkInTime).getTime() : new Date(b.date).getTime();
            return aTime - bTime;
        });
    },
};
