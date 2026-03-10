import { Prisma } from "@prisma/client";
import { AppError } from "@/lib/app-error";
import db from "@/lib/db";

type AdmissionStatus = "Admitted" | "UnderObservation" | "ReadyForDischarge" | "Discharged";
type AdmissionSeverity = "Critical" | "Moderate" | "Stable";
type AdmissionNoteType = "MONITORING" | "STATUS" | "TEST" | "PROCEDURE" | "FOLLOW_UP";
type DbExecutor = Prisma.TransactionClient | typeof db;

const ACTIVE_ADMISSION_CONFLICT_MESSAGE = "Patient already has an active admission in this clinic";

type AdmissionFilter = {
  clinicId: string;
  doctorId?: string;
  patientId?: string;
  status?: AdmissionStatus | "all";
  severity?: AdmissionSeverity | "all";
  search?: string;
};

function normalizeStatus(value?: string | null): AdmissionStatus | undefined {
  if (value === "Admitted" || value === "UnderObservation" || value === "ReadyForDischarge" || value === "Discharged") {
    return value;
  }
  return undefined;
}

function normalizeSeverity(value?: string | null): AdmissionSeverity | undefined {
  if (value === "Critical" || value === "Moderate" || value === "Stable") {
    return value;
  }
  return undefined;
}

function normalizeNoteType(value?: string | null): AdmissionNoteType {
  if (value === "STATUS" || value === "TEST" || value === "PROCEDURE" || value === "FOLLOW_UP") {
    return value;
  }
  return "MONITORING";
}

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isWriteConflictError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

function buildActiveAdmissionKey(clinicId: string, patientId: string) {
  return `clinic:${clinicId}:patient:${patientId}`;
}

function isActiveAdmissionStatus(status?: string | null) {
  return status !== "Discharged";
}

async function acquireActiveAdmissionLock(executor: DbExecutor, clinicId: string, patientId: string) {
  try {
    await executor.activeAdmissionLock.create({
      data: {
        key: buildActiveAdmissionKey(clinicId, patientId),
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error) || isWriteConflictError(error)) {
      throw new AppError(ACTIVE_ADMISSION_CONFLICT_MESSAGE, 409, "ACTIVE_ADMISSION_CONFLICT");
    }
    throw error;
  }
}

async function releaseActiveAdmissionLock(executor: DbExecutor, clinicId: string, patientId: string) {
  await executor.activeAdmissionLock.deleteMany({
    where: {
      key: buildActiveAdmissionKey(clinicId, patientId),
    },
  });
}

function buildSearchWhere(search?: string) {
  if (!search?.trim()) return undefined;
  return {
    OR: [
      { patient: { name: { contains: search.trim(), mode: "insensitive" as const } } },
      { reason: { contains: search.trim(), mode: "insensitive" as const } },
      { symptoms: { has: search.trim() } },
      { roomNumber: { contains: search.trim(), mode: "insensitive" as const } },
      { scheduledProcedure: { contains: search.trim(), mode: "insensitive" as const } },
    ],
  };
}

export const admissionService = {
  normalizeStatus,
  normalizeSeverity,
  normalizeNoteType,

  async getAll(filter: AdmissionFilter) {
    const where: any = {
      clinicId: filter.clinicId,
      ...(buildSearchWhere(filter.search) || {}),
    };

    if (filter.doctorId) where.doctorId = filter.doctorId;
    if (filter.patientId) where.patientId = filter.patientId;
    if (filter.status && filter.status !== "all") where.status = normalizeStatus(filter.status);
    if (filter.severity && filter.severity !== "all") where.severity = normalizeSeverity(filter.severity);

    return db.admission.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            name: true,
            age: true,
            gender: true,
            phone: true,
            bloodGroup: true,
            allergies: true,
            status: true,
            lastVisit: true,
          },
        },
        doctor: {
          select: {
            id: true,
            name: true,
          },
        },
        admittedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        updates: {
          orderBy: { createdAt: "desc" },
          take: 5,
          include: {
            author: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        },
      },
      orderBy: [
        { severity: "asc" },
        { updatedAt: "desc" },
      ],
    });
  },

  async getById(id: string, clinicId: string) {
    return db.admission.findFirst({
      where: { id, clinicId },
      include: {
        patient: {
          include: {
            encounters: {
              orderBy: { encounterDate: "desc" },
              take: 10,
              include: {
                doctor: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
                prescription: {
                  include: {
                    items: true,
                  },
                },
              },
            },
            prescriptions: {
              orderBy: { date: "desc" },
              take: 10,
              include: {
                items: true,
              },
            },
          },
        },
        doctor: {
          select: {
            id: true,
            name: true,
          },
        },
        admittedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        updates: {
          orderBy: { createdAt: "desc" },
          include: {
            author: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        },
      },
    });
  },

  async create(input: {
    clinicId: string;
    patientId: string;
    doctorId: string;
    admittedById?: string;
    reason: string;
    symptoms: string[];
    severity: AdmissionSeverity;
    roomNumber?: string;
    bedNumber?: string;
    monitoringFrequency?: string;
    nextCheckupAt?: Date;
    followUpDate?: Date;
    scheduledProcedure?: string;
    carePlan?: string;
    latestHealthUpdate?: string;
    latestDoctorNotes?: string;
    latestTestsSummary?: string;
    latestVitals?: Record<string, unknown>;
  }) {
    const existing = await db.admission.findFirst({
      where: {
        clinicId: input.clinicId,
        patientId: input.patientId,
        status: { not: "Discharged" },
      },
      select: { id: true },
    });

    if (existing) {
      throw new AppError(ACTIVE_ADMISSION_CONFLICT_MESSAGE, 409, "ACTIVE_ADMISSION_CONFLICT");
    }

    return db.$transaction(async (tx) => {
      const activeExisting = await tx.admission.findFirst({
        where: {
          clinicId: input.clinicId,
          patientId: input.patientId,
          status: { not: "Discharged" },
        },
        select: { id: true },
      });

      if (activeExisting) {
        throw new AppError(ACTIVE_ADMISSION_CONFLICT_MESSAGE, 409, "ACTIVE_ADMISSION_CONFLICT");
      }

      await acquireActiveAdmissionLock(tx, input.clinicId, input.patientId);

      return tx.admission.create({
        data: {
          clinicId: input.clinicId,
          patientId: input.patientId,
          doctorId: input.doctorId,
          admittedById: input.admittedById,
          reason: input.reason,
          symptoms: input.symptoms,
          severity: input.severity,
          roomNumber: input.roomNumber,
          bedNumber: input.bedNumber,
          monitoringFrequency: input.monitoringFrequency,
          nextCheckupAt: input.nextCheckupAt,
          followUpDate: input.followUpDate,
          scheduledProcedure: input.scheduledProcedure,
          carePlan: input.carePlan,
          latestHealthUpdate: input.latestHealthUpdate,
          latestDoctorNotes: input.latestDoctorNotes,
          latestTestsSummary: input.latestTestsSummary,
          latestVitals: (input.latestVitals as Prisma.InputJsonValue | undefined) || undefined,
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
      });
    });
  },

  async update(id: string, clinicId: string, input: {
    doctorId?: string;
    status?: AdmissionStatus;
    severity?: AdmissionSeverity;
    reason?: string;
    symptoms?: string[];
    roomNumber?: string | null;
    bedNumber?: string | null;
    monitoringFrequency?: string | null;
    nextCheckupAt?: Date | null;
    followUpDate?: Date | null;
    scheduledProcedure?: string | null;
    carePlan?: string | null;
    latestHealthUpdate?: string | null;
    latestDoctorNotes?: string | null;
    latestTestsSummary?: string | null;
    latestVitals?: Record<string, unknown> | null;
    dischargedAt?: Date | null;
  }) {
    return db.$transaction(async (tx) => {
      const existing = await tx.admission.findFirst({
        where: { id, clinicId },
        select: {
          id: true,
          clinicId: true,
          patientId: true,
          status: true,
        },
      });

      if (!existing) {
        return { count: 0 };
      }

      const nextStatus = input.status ?? existing.status;

      if (!isActiveAdmissionStatus(existing.status) && isActiveAdmissionStatus(nextStatus)) {
        await acquireActiveAdmissionLock(tx, existing.clinicId, existing.patientId);
      }

      const result = await tx.admission.updateMany({
        where: { id, clinicId },
        data: {
          ...input,
          latestVitals: (input.latestVitals as Prisma.InputJsonValue | null | undefined) ?? undefined,
        },
      });

      if (isActiveAdmissionStatus(existing.status) && !isActiveAdmissionStatus(nextStatus)) {
        await releaseActiveAdmissionLock(tx, existing.clinicId, existing.patientId);
      }

      return result;
    });
  },

  async addUpdate(input: {
    admissionId: string;
    clinicId: string;
    authorId?: string;
    authorRole?: string;
    noteType?: string;
    summary: string;
    vitals?: Record<string, unknown>;
    severity?: string;
    status?: string;
    scheduledProcedure?: string;
    nextCheckupAt?: Date;
    followUpDate?: Date;
  }) {
    const admission = await db.admission.findFirst({
      where: {
        id: input.admissionId,
        clinicId: input.clinicId,
      },
      select: {
        id: true,
        patientId: true,
        status: true,
      },
    });

    if (!admission) {
      throw new AppError("Admission not found", 404, "ADMISSION_NOT_FOUND");
    }

    const status = normalizeStatus(input.status);
    const severity = normalizeSeverity(input.severity);
    const noteType = normalizeNoteType(input.noteType);

    return db.$transaction(async (tx) => {
      const update = await tx.admissionUpdate.create({
        data: {
          admissionId: input.admissionId,
          authorId: input.authorId,
          authorRole: input.authorRole,
          noteType,
          summary: input.summary,
          vitals: (input.vitals as Prisma.InputJsonValue | undefined) || undefined,
          severity,
          status,
          scheduledProcedure: input.scheduledProcedure,
          nextCheckupAt: input.nextCheckupAt,
          followUpDate: input.followUpDate,
        },
        include: {
          author: {
            select: {
              id: true,
              name: true,
              role: true,
            },
          },
        },
      });

      if (isActiveAdmissionStatus(admission.status) && status === "Discharged") {
        await releaseActiveAdmissionLock(tx, input.clinicId, admission.patientId);
      } else if (!isActiveAdmissionStatus(admission.status) && status && isActiveAdmissionStatus(status)) {
        await acquireActiveAdmissionLock(tx, input.clinicId, admission.patientId);
      }

      await tx.admission.update({
        where: { id: input.admissionId },
        data: {
          status: status || undefined,
          severity: severity || undefined,
          scheduledProcedure: input.scheduledProcedure ?? undefined,
          nextCheckupAt: input.nextCheckupAt ?? undefined,
          followUpDate: input.followUpDate ?? undefined,
          latestHealthUpdate: input.summary,
          latestVitals: (input.vitals as Prisma.InputJsonValue | undefined) || undefined,
          dischargedAt: status === "Discharged" ? new Date() : undefined,
        },
      });

      return update;
    });
  },
};
