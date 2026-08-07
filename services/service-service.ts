import db from "@/lib/db";
import { currentClinicId } from "@/lib/tenant-context";
import { AppError } from "@/lib/app-error";
import { Service, Prisma } from "@prisma/client";

export const serviceService = {
    /**
     * Get all active services
     */
    getAll: async (activeOnly: boolean = true): Promise<Service[]> => {
        return await db.service.findMany({
            where: activeOnly ? { active: true } : undefined,
            orderBy: { name: "asc" },
        });
    },

    /**
     * Get a single service by ID
     */
    getById: async (id: string): Promise<Service | null> => {
        return await db.service.findUnique({
            where: { id },
        });
    },

    /**
     * Create a new service
     */
    create: async (data: {
        name: string;
        price: number;
        active?: boolean;
    }): Promise<Service> => {
        return await db.service.create({
            data: {
                clinicId: currentClinicId(),
                name: data.name,
                price: data.price,
                active: data.active ?? true,
            },
        });
    },

    /**
     * Update a service
     */
    update: async (id: string, data: Partial<Service>): Promise<Service> => {
        return await db.service.update({
            where: { id },
            data,
        });
    },

    /**
     * Toggle service active status
     */
    toggleActive: async (id: string): Promise<Service> => {
        const service = await db.service.findUnique({ where: { id } });

        if (!service) {
            throw new AppError("Service not found", 404, "SERVICE_NOT_FOUND");
        }

        return await db.service.update({
            where: { id },
            data: { active: !service.active },
        });
    },

    /**
     * Delete a service (soft delete by setting active to false)
     */
    delete: async (id: string): Promise<Service> => {
        return await db.service.update({
            where: { id },
            data: { active: false },
        });
    },
};
