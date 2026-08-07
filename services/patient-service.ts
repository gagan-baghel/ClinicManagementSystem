import db from "@/lib/db";
import { Patient, Prisma } from "@prisma/client";
import { currentClinicId } from "@/lib/tenant-context";

interface PaginationOptions {
    page?: number;
    limit?: number;
}

interface PatientFilter {
    status?: string;
    search?: string;
}

export const patientService = {
    /**
     * Get all patients with optional filtering, search, and pagination
     */
    getAll: async (
        filter?: PatientFilter,
        pagination?: PaginationOptions
    ): Promise<Patient[]> => {
        const { page = 1, limit = 50 } = pagination || {};
        const skip = (page - 1) * limit;

        const where: Prisma.PatientWhereInput = {};

        // Status filter
        if (filter?.status) {
            where.status = filter.status;
        }

        // Search by name or phone (case-insensitive)
        if (filter?.search) {
            where.OR = [
                { name: { contains: filter.search, mode: "insensitive" } },
                { phone: { contains: filter.search, mode: "insensitive" } },
                { email: { contains: filter.search, mode: "insensitive" } },
            ];
        }

        return await db.patient.findMany({
            where,
            orderBy: { updatedAt: "desc" },
            skip,
            take: limit,
        });
    },

    /**
     * Get a single patient by ID with encounter history
     */
    getById: async (id: string): Promise<Patient | null> => {
        return await db.patient.findUnique({
            where: { id },
            include: {
                appointments: {
                    orderBy: { date: "desc" },
                    take: 10,
                },
                encounters: {
                    orderBy: { encounterDate: "desc" },
                    take: 50,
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
                bills: {
                    orderBy: { date: "desc" },
                    take: 10,
                },
            },
        });
    },

    /**
     * Create a new patient
     */
    create: async (data: Prisma.PatientCreateInput): Promise<Patient> => {
        const normalizedData: Prisma.PatientCreateInput = {
            clinicId: currentClinicId(),
            name: data.name,
            age: data.age,
            gender: data.gender,
            phone: data.phone,
            email: data.email,
            address: data.address,
            notes: data.notes,
            bloodGroup: data.bloodGroup,
            allergies: data.allergies,
            emergencyContact: data.emergencyContact,
            insuranceInfo: data.insuranceInfo,
            status: "Active",
            lastVisit: new Date(),
        };

        return await db.patient.create({
            data: normalizedData,
        });
    },

    /**
     * Update a patient
     */
    update: async (id: string, data: Partial<Patient>): Promise<Patient> => {
        return await db.patient.update({
            where: { id },
            data,
        });
    },

    /**
     * Get patient count
     */
    getCount: async (status?: string): Promise<number> => {
        return await db.patient.count({
            where: status ? { status } : undefined,
        });
    },

    /**
     * Search patients by name or phone
     */
    search: async (query: string, limit: number = 10): Promise<Patient[]> => {
        return await db.patient.findMany({
            where: {
                OR: [
                    { name: { contains: query, mode: "insensitive" } },
                    { phone: { contains: query, mode: "insensitive" } },
                ],
            },
            take: limit,
            orderBy: { name: "asc" },
        });
    },
};
