import db, { type DbExecutor } from "@/lib/db";
import { currentClinicId } from "@/lib/tenant-context";
import { AppError } from "@/lib/app-error";
import { Appointment, Prisma } from "@prisma/client";
import {
    AppointmentStatus,
    UserRole,
    canRoleTransitionAppointmentStatus,
    canTransitionAppointmentStatus,
    isAppointmentStatus,
} from "@/lib/workflow";
import { billingService } from "@/services/billing-service";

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
    doctor?: {
        clinicId?: string;
    };
}

interface AppointmentCreateOptions {
    allowOutsideWorkingHours?: boolean;
}

interface AppointmentUpdateOptions {
    allowOutsideWorkingHours?: boolean;
}

const CLINIC_OPEN_MINUTES = 9 * 60;   // 09:00
const CLINIC_CLOSE_MINUTES = 18 * 60; // 18:00
const SLOT_MINUTES = 15;
const SLOT_CONFLICT_MESSAGE = "Doctor already has an appointment in this time slot";


type StatusActor = { id: string; role: UserRole };

function parseTimeToMinutes(raw: string): number | null {
    if (!raw) return null;
    const value = raw.trim().toLowerCase();

    const hhmm = value.match(/^(\d{1,2}):(\d{2})$/);
    if (hhmm) {
        const h = parseInt(hhmm[1], 10);
        const m = parseInt(hhmm[2], 10);
        if (h >= 0 && h < 24 && m >= 0 && m < 60) return h * 60 + m;
        return null;
    }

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

function isUniqueConstraintError(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isWriteConflictError(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

function assertSlotAligned(minutes: number) {
    if (minutes % SLOT_MINUTES !== 0) {
        throw new AppError(`Appointment time must be in ${SLOT_MINUTES}-minute intervals`, 400, "INVALID_SLOT_INTERVAL");
    }
}

function getDayRange(date: Date) {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    return { dayStart, dayEnd };
}

function getUtcDayRange(date: Date) {
    const dayStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const dayEnd = new Date(dayStart);
    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
    return { dayStart, dayEnd };
}

function formatDateKey(date: Date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function buildAppointmentSlotKey(doctorId: string, date: Date, minutes: number) {
    return `doctor:${doctorId}:day:${formatDateKey(date)}:minute:${String(minutes).padStart(4, "0")}`;
}

function deriveQueueToken(minutes: number) {
    return Math.floor(minutes / SLOT_MINUTES) + 1;
}

function isLockManagedAppointmentStatus(status: string) {
    return status !== "Cancelled" && status !== "NoShow";
}

async function acquireAppointmentSlotLock(executor: DbExecutor, doctorId: string, date: Date, minutes: number) {
    try {
        await executor.appointmentSlotLock.create({
            data: {
                key: buildAppointmentSlotKey(doctorId, date, minutes),
            },
        });
    } catch (error) {
        if (isUniqueConstraintError(error) || isWriteConflictError(error)) {
            throw new AppError(SLOT_CONFLICT_MESSAGE, 409, "APPOINTMENT_SLOT_CONFLICT");
        }
        throw error;
    }
}

async function releaseAppointmentSlotLock(executor: DbExecutor, doctorId: string, date: Date, minutes: number) {
    await executor.appointmentSlotLock.deleteMany({
        where: {
            key: buildAppointmentSlotKey(doctorId, date, minutes),
        },
    });
}

async function recordStatusTransition(
    executor: DbExecutor,
    data: {
        appointmentId: string;
        fromStatus: AppointmentStatus;
        toStatus: AppointmentStatus;
        reason?: string;
        actor?: StatusActor;
    }
) {
    await executor.appointmentStatusTransition.create({
        data: {
            appointmentId: data.appointmentId,
            fromStatus: data.fromStatus,
            toStatus: data.toStatus,
            reason: data.reason,
            actorId: data.actor?.id,
            actorRole: data.actor?.role,
        },
    });
}

async function recordStatusTransitionSafe(
    data: {
        appointmentId: string;
        fromStatus: AppointmentStatus;
        toStatus: AppointmentStatus;
        reason?: string;
        actor?: StatusActor;
    }
) {
    try {
        await recordStatusTransition(db, data);
    } catch (error) {
        // Status transition audit should never block the user flow.
        console.error("Failed to record appointment status transition:", error);
    }
}

async function assertDoctorAssignable(doctorId: string) {
    const doctor = await db.user.findUnique({
        where: { id: doctorId },
        select: {
            id: true,
            role: true,
            isActive: true,
        },
    });

    if (!doctor || doctor.role !== "doctor" || !doctor.isActive) {
        throw new AppError("Selected doctor is unavailable", 400, "DOCTOR_UNAVAILABLE");
    }
}

function getPriorityWeight(priority: string) {
    return priority === "Urgent" ? 0 : 1;
}

function getStatusWeight(status: string) {
    if (status === "InProgress") return 0;
    if (status === "InQueue") return 1;
    if (status === "Arrived") return 2;
    if (status === "OnHold") return 3;
    return 4;
}

export const appointmentService = {
    getAll: async (
        filter?: AppointmentFilter,
        pagination?: PaginationOptions
    ): Promise<Appointment[]> => {
        const { page = 1, limit = 50 } = pagination || {};
        const skip = (page - 1) * limit;

        return await db.appointment.findMany({
            where: filter,
            include: {
                patient: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
                doctor: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
                encounter: {
                    select: {
                        id: true,
                        prescription: {
                            select: {
                                id: true,
                            },
                        },
                    },
                },
            },
            orderBy: { date: "asc" },
            skip,
            take: limit,
        });
    },

    getById: async (id: string): Promise<Appointment | null> => {
        return await db.appointment.findUnique({
            where: { id },
            include: {
                patient: {
                    select: {
                        id: true,
                        name: true,
                        phone: true,
                    },
                },
                doctor: {
                    select: {
                        id: true,
                        name: true,
                        role: true,
                        clinicId: true,
                        isActive: true,
                    },
                },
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

    getStats: async () => {
        const [total, scheduled, completed, cancelled] = await Promise.all([
            db.appointment.count(),
            db.appointment.count({ where: { status: "Scheduled" } }),
            db.appointment.count({ where: { status: "Completed" } }),
            db.appointment.count({ where: { status: "Cancelled" } }),
        ]);

        return { total, scheduled, completed, cancelled };
    },

    create: async (
        data: Omit<Prisma.AppointmentCreateInput, "status">,
        options?: AppointmentCreateOptions
    ): Promise<Appointment> => {
        const doctorId = data.doctor?.connect?.id;
        const appointmentDate = data.date as Date;
        const appointmentTime = data.time as string;

        if (!doctorId) {
            throw new AppError("Doctor ID is required", 400, "DOCTOR_ID_REQUIRED");
        }

        await assertDoctorAssignable(doctorId);

        const requestedMinutes = parseTimeToMinutes(appointmentTime);
        if (requestedMinutes === null) {
            throw new AppError("Invalid appointment time format", 400, "INVALID_APPOINTMENT_TIME");
        }
        assertSlotAligned(requestedMinutes);

        const isEmergencyOverride = Boolean(options?.allowOutsideWorkingHours);
        const isUrgent = (data.priority as string) === "Urgent";
        if (isEmergencyOverride && !isUrgent) {
            throw new AppError("Emergency override is allowed only for urgent appointments.", 400, "INVALID_EMERGENCY_OVERRIDE");
        }

        if (!isWithinClinicHours(requestedMinutes) && !(isEmergencyOverride && isUrgent)) {
            throw new AppError("Appointment is outside clinic working hours (09:00-18:00)", 400, "OUTSIDE_WORKING_HOURS");
        }

        const scheduledAt = new Date(appointmentDate);
        scheduledAt.setHours(Math.floor(requestedMinutes / 60), requestedMinutes % 60, 0, 0);
        if (scheduledAt.getTime() < Date.now() - 60_000) {
            throw new AppError("Appointment cannot be scheduled in the past", 400, "APPOINTMENT_IN_PAST");
        }

        const { dayStart, dayEnd } = getDayRange(appointmentDate);

        const sameDayAppointments = await db.appointment.findMany({
            where: {
                doctorId,
                date: { gte: dayStart, lt: dayEnd },
                status: { notIn: ["Cancelled", "NoShow"] },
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
            throw new AppError(SLOT_CONFLICT_MESSAGE, 409, "APPOINTMENT_SLOT_CONFLICT");
        }

        const patientId = data.patient?.connect?.id;
        if (patientId) {
            const duplicate = await db.appointment.findFirst({
                where: {
                    patientId,
                    doctorId,
                    date: { gte: dayStart, lt: dayEnd },
                    time: appointmentTime,
                    status: { notIn: ["Cancelled", "NoShow"] },
                },
                select: { id: true },
            });
            if (duplicate) {
                throw new AppError("This patient is already scheduled with this doctor at the same date and time", 409, "DUPLICATE_APPOINTMENT");
            }
        }

        const queueToken = deriveQueueToken(requestedMinutes);

        return await db.$transaction(async (tx) => {
            await acquireAppointmentSlotLock(tx, doctorId, appointmentDate, requestedMinutes);

            return tx.appointment.create({
                data: {
                    ...data,
                    status: "Scheduled",
                    queueToken,
                },
                include: {
                    patient: true,
                },
            });
        });
    },

    update: async (
        id: string,
        data: Partial<Appointment>,
        options?: AppointmentUpdateOptions
    ): Promise<Appointment> => {
        if (data.time || data.date || data.doctorId) {
            const existing = await db.appointment.findUnique({
                where: { id },
                select: {
                    id: true,
                    doctorId: true,
                    date: true,
                    time: true,
                    priority: true,
                    status: true,
                },
            });

            if (!existing) {
                throw new AppError("Appointment not found", 404, "APPOINTMENT_NOT_FOUND");
            }

            const nextDoctorId = data.doctorId || existing.doctorId;
            const nextDate = data.date ? new Date(data.date as any) : existing.date;
            const nextTime = data.time || existing.time;
            const nextPriority = (data.priority as string) || existing.priority;

            if (Number.isNaN(nextDate.getTime())) {
                throw new AppError("Invalid appointment date", 400, "INVALID_APPOINTMENT_DATE");
            }

            await assertDoctorAssignable(nextDoctorId);

            const nextMinutes = parseTimeToMinutes(nextTime);
            if (nextMinutes === null) {
                throw new AppError("Invalid appointment time format", 400, "INVALID_APPOINTMENT_TIME");
            }
            assertSlotAligned(nextMinutes);

            const existingMinutes = parseTimeToMinutes(existing.time);
            if (existingMinutes === null) {
                throw new AppError("Existing appointment has invalid time format", 400, "INVALID_EXISTING_APPOINTMENT_TIME");
            }
            assertSlotAligned(existingMinutes);

            const isEmergencyOverride = Boolean(options?.allowOutsideWorkingHours);
            const isUrgent = nextPriority === "Urgent";
            if (isEmergencyOverride && !isUrgent) {
                throw new AppError("Emergency override is allowed only for urgent appointments.", 400, "INVALID_EMERGENCY_OVERRIDE");
            }

            if (!isWithinClinicHours(nextMinutes) && !(isEmergencyOverride && isUrgent)) {
                throw new AppError("Appointment is outside clinic working hours (09:00-18:00)", 400, "OUTSIDE_WORKING_HOURS");
            }

            const scheduledAt = new Date(nextDate);
            scheduledAt.setHours(Math.floor(nextMinutes / 60), nextMinutes % 60, 0, 0);
            if (scheduledAt.getTime() < Date.now() - 60_000) {
                throw new AppError("Appointment cannot be scheduled in the past", 400, "APPOINTMENT_IN_PAST");
            }

            const { dayStart, dayEnd } = getDayRange(nextDate);

            const sameDayAppointments = await db.appointment.findMany({
                where: {
                    doctorId: nextDoctorId,
                    date: { gte: dayStart, lt: dayEnd },
                    status: { notIn: ["Cancelled", "NoShow"] },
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
                throw new AppError(SLOT_CONFLICT_MESSAGE, 409, "APPOINTMENT_SLOT_CONFLICT");
            }

            const currentSlotKey = buildAppointmentSlotKey(existing.doctorId, existing.date, existingMinutes);
            const nextSlotKey = buildAppointmentSlotKey(nextDoctorId, nextDate, nextMinutes);

            return await db.$transaction(async (tx) => {
                if (isLockManagedAppointmentStatus(existing.status) && currentSlotKey !== nextSlotKey) {
                    await acquireAppointmentSlotLock(tx, nextDoctorId, nextDate, nextMinutes);
                }

                const updated = await tx.appointment.update({
                    where: { id },
                    data: {
                        ...data,
                        queueToken: deriveQueueToken(nextMinutes),
                    },
                    include: {
                        patient: true,
                    },
                });

                if (isLockManagedAppointmentStatus(existing.status) && currentSlotKey !== nextSlotKey) {
                    await releaseAppointmentSlotLock(tx, existing.doctorId, existing.date, existingMinutes);
                }

                return updated;
            });
        }

        return await db.appointment.update({
            where: { id },
            data,
            include: {
                patient: true,
            },
        });
    },

    updateStatus: async (
        id: string,
        status: string,
        expectedCurrentStatus?: string,
        options?: { allowNoPrescription?: boolean; transitionReason?: string },
        actor?: StatusActor
    ): Promise<Appointment> => {
        if (!isAppointmentStatus(status)) {
            throw new AppError("Invalid appointment status", 400, "INVALID_APPOINTMENT_STATUS");
        }

        const nextStatus = status as AppointmentStatus;
        const now = new Date();
        let transitionFromStatus: AppointmentStatus | null = null;
        let draftBillPayload: { patientId: string; encounterId: string; appointmentType: string } | null = null;

        const updated = await db.$transaction(async (tx) => {
            const existing = await tx.appointment.findUnique({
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
                throw new AppError("Appointment not found", 404, "APPOINTMENT_NOT_FOUND");
            }

            if (!isAppointmentStatus(existing.status)) {
                throw new AppError("Appointment has invalid current status", 400, "INVALID_CURRENT_APPOINTMENT_STATUS");
            }

            const currentStatus = existing.status as AppointmentStatus;

            if (expectedCurrentStatus && existing.status !== expectedCurrentStatus) {
                // Idempotent success path for duplicate/retried requests.
                if (existing.status === nextStatus) {
                    return await tx.appointment.findUniqueOrThrow({
                        where: { id },
                        include: { patient: true },
                    });
                }
                throw new AppError(`Status changed by another user. Current status is ${existing.status}. Please refresh.`, 409, "APPOINTMENT_STATUS_STALE");
            }

            if (nextStatus === currentStatus) {
                return await tx.appointment.findUniqueOrThrow({
                    where: { id },
                    include: { patient: true },
                });
            }

            if (!canTransitionAppointmentStatus(currentStatus, nextStatus)) {
                throw new AppError(`Invalid status transition from ${currentStatus} to ${nextStatus}`, 400, "INVALID_APPOINTMENT_STATUS_TRANSITION");
            }

            if (actor) {
                if (actor.role === "doctor" && existing.doctorId !== actor.id) {
                    throw new AppError("Doctor can only update appointments assigned to them.", 403, "DOCTOR_APPOINTMENT_FORBIDDEN");
                }

                if (!canRoleTransitionAppointmentStatus(actor.role, currentStatus, nextStatus)) {
                    throw new AppError(`${actor.role} role cannot move appointment from ${currentStatus} to ${nextStatus}`, 403, "APPOINTMENT_ROLE_TRANSITION_FORBIDDEN");
                }
            }

            if (nextStatus === "InProgress") {
                if (!actor || (actor.role !== "doctor" && actor.role !== "admin")) {
                    throw new AppError("Only doctor or admin can start consultation.", 403, "CONSULTATION_START_FORBIDDEN");
                }
                if (actor.role === "doctor" && existing.doctorId !== actor.id) {
                    throw new AppError("Doctor can only start consultation for assigned patients.", 403, "CONSULTATION_START_ASSIGNMENT_FORBIDDEN");
                }

                const { dayStart, dayEnd } = getUtcDayRange(existing.date);
                const alreadyInProgress = await tx.appointment.findFirst({
                    where: {
                        doctorId: existing.doctorId,
                        status: "InProgress",
                        date: {
                            gte: dayStart,
                            lt: dayEnd,
                        },
                        id: { not: id },
                    },
                    select: { id: true },
                });

                if (alreadyInProgress) {
                    throw new AppError("Doctor already has a patient in progress. Complete current diagnosis before sending next patient.", 409, "DOCTOR_ALREADY_IN_PROGRESS");
                }

                if (!existing.encounter) {
                    await tx.encounter.create({
                        data: {
                            clinicId: currentClinicId(),
                            appointmentId: existing.id,
                            patientId: existing.patientId,
                            doctorId: existing.doctorId,
                            chiefComplaint: existing.reason || "Consultation",
                            diagnosis: existing.reason || "Under evaluation",
                            status: "InProgress",
                        },
                    });
                }
            }

            let candidateDraftBillPayload: { patientId: string; encounterId: string; appointmentType: string } | null = null;

            if (nextStatus === "Completed") {
                if (!existing.encounter) {
                    throw new AppError("Start consultation first before marking diagnosis complete.", 400, "CONSULTATION_NOT_STARTED");
                }
                if (!existing.encounter?.prescription && !options?.allowNoPrescription) {
                    throw new AppError("Cannot mark diagnosis complete before saving prescription.", 400, "PRESCRIPTION_REQUIRED");
                }

                await tx.encounter.update({
                    where: { id: existing.encounter.id },
                    data: {
                        status: "Completed",
                        ...(options?.allowNoPrescription && !existing.encounter.prescription
                            ? { notes: existing.encounter.notes || "Completed without prescription." }
                            : {}),
                    },
                });

                candidateDraftBillPayload = {
                    patientId: existing.patientId,
                    encounterId: existing.encounter.id,
                    appointmentType: existing.type || "Consultation",
                };
            }

            const updateData: Prisma.AppointmentUpdateInput = {
                status: nextStatus,
            };

            if (nextStatus === "Arrived") {
                updateData.arrivedAt = now;
                updateData.checkInTime = existing.checkInTime || now;
                if (!existing.queueToken || existing.queueToken <= 0) {
                    const existingMinutes = parseTimeToMinutes(existing.time);
                    if (existingMinutes !== null) {
                        updateData.queueToken = deriveQueueToken(existingMinutes);
                    }
                }
            } else if (nextStatus === "InQueue") {
                updateData.inQueueAt = now;
                updateData.checkInTime = existing.checkInTime || now;
                if (!existing.queueToken || existing.queueToken <= 0) {
                    const existingMinutes = parseTimeToMinutes(existing.time);
                    if (existingMinutes !== null) {
                        updateData.queueToken = deriveQueueToken(existingMinutes);
                    }
                }
            } else if (nextStatus === "InProgress") {
                updateData.startedAt = now;
                updateData.checkInTime = existing.checkInTime || now;
            } else if (nextStatus === "OnHold") {
                updateData.onHoldAt = now;
            } else if (nextStatus === "NoShow") {
                updateData.noShowAt = now;
            } else if (nextStatus === "Completed") {
                updateData.completedAt = now;
            } else if (nextStatus === "Cancelled") {
                updateData.cancelledAt = now;
                if (options?.transitionReason) {
                    updateData.cancellationReason = options.transitionReason;
                }
            }

            const updateResult = await tx.appointment.updateMany({
                where: {
                    id,
                    status: currentStatus,
                },
                data: updateData,
            });

            if (updateResult.count === 0) {
                const latest = await tx.appointment.findUnique({
                    where: { id },
                    include: { patient: true },
                });
                if (!latest) {
                    throw new AppError("Appointment not found", 404, "APPOINTMENT_NOT_FOUND");
                }
                if (latest.status === nextStatus) {
                    return latest;
                }
                throw new AppError(`Status changed by another user. Current status is ${latest.status}. Please refresh.`, 409, "APPOINTMENT_STATUS_STALE");
            }

            transitionFromStatus = currentStatus;
            draftBillPayload = candidateDraftBillPayload;

            if (nextStatus === "Cancelled" || nextStatus === "NoShow") {
                const existingMinutes = parseTimeToMinutes(existing.time);
                if (existingMinutes !== null) {
                    await releaseAppointmentSlotLock(tx, existing.doctorId, existing.date, existingMinutes);
                }
            }

            return await tx.appointment.findUniqueOrThrow({
                where: { id },
                include: { patient: true },
            });
        }, {
            maxWait: 5000,
            timeout: 15000,
        });

        if (draftBillPayload) {
            try {
                await billingService.ensureDraftForEncounter(draftBillPayload);
            } catch (error) {
                // Do not fail status transitions because of downstream bill draft generation.
                console.error("Failed to create draft bill after completion:", error);
            }
        }

        if (transitionFromStatus) {
            await recordStatusTransitionSafe({
                appointmentId: id,
                fromStatus: transitionFromStatus,
                toStatus: nextStatus,
                reason: options?.transitionReason,
                actor,
            });
        }

        return updated;
    },

    cancel: async (id: string, reason: string, actor?: StatusActor): Promise<Appointment> => {
        const cancellationReason = String(reason || "").trim();
        if (cancellationReason.length < 3) {
            throw new AppError("Cancellation reason is required", 400, "CANCELLATION_REASON_REQUIRED");
        }

        return await appointmentService.updateStatus(
            id,
            "Cancelled",
            undefined,
            { transitionReason: cancellationReason },
            actor
        );
    },

    getQueueForDoctor: async (doctorId: string, targetDate?: Date): Promise<Appointment[]> => {
        const dayStart = targetDate ? new Date(targetDate) : new Date();
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dayStart);
        dayEnd.setDate(dayEnd.getDate() + 1);

        const queue = await db.appointment.findMany({
            where: {
                doctorId,
                date: {
                    gte: dayStart,
                    lt: dayEnd,
                },
                status: {
                    in: ["Scheduled", "Arrived", "InQueue", "InProgress", "OnHold"],
                },
            },
            include: {
                patient: true,
                doctor: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
            orderBy: [{ date: "asc" }, { time: "asc" }],
        });

        return queue.sort((a, b) => {
            const statusDelta = getStatusWeight(a.status) - getStatusWeight(b.status);
            if (statusDelta !== 0) return statusDelta;

            const priorityDelta = getPriorityWeight(a.priority) - getPriorityWeight(b.priority);
            if (priorityDelta !== 0) return priorityDelta;

            const aArrival = a.arrivedAt || a.inQueueAt || a.checkInTime || a.date;
            const bArrival = b.arrivedAt || b.inQueueAt || b.checkInTime || b.date;
            const timeDelta = new Date(aArrival).getTime() - new Date(bArrival).getTime();
            if (timeDelta !== 0) return timeDelta;

            return (a.queueToken || 0) - (b.queueToken || 0);
        });
    },
};
