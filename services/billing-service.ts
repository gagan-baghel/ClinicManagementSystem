import db from "@/lib/db";
import { Bill, Prisma } from "@prisma/client";

interface PaginationOptions {
    page?: number;
    limit?: number;
}

interface BillFilter {
    patientId?: string;
    status?: string;
    startDate?: Date;
    endDate?: Date;
}

export const billingService = {
    /**
     * Create a new bill with automatic calculations
     */
    create: async (data: {
        patientId: string;
        encounterId?: string;
        items: { description: string; amount: number }[];
        tax: number;
        discount: number;
        paymentMethod: string;
        paidAmount?: number;
        dueDate?: Date;
    }): Promise<Bill> => {
        // Calculate amounts
        const subtotal = data.items.reduce((sum, item) => sum + item.amount, 0);
        const totalAmount = subtotal + data.tax - data.discount;
        const paidAmount = data.paidAmount || 0;
        const balanceAmount = totalAmount - paidAmount;

        // Determine status
        let status: string;
        if (paidAmount === 0) {
            status = "Pending";
        } else if (balanceAmount > 0) {
            status = "PartiallyPaid";
        } else {
            status = "Paid";
        }

        return await db.bill.create({
            data: {
                patientId: data.patientId,
                encounterId: data.encounterId,
                subtotal,
                totalAmount,
                tax: data.tax,
                discount: data.discount,
                paidAmount,
                balanceAmount,
                status,
                paymentMethod: data.paymentMethod,
                paidAt: paidAmount >= totalAmount ? new Date() : null,
                dueDate: data.dueDate,
                items: {
                    create: data.items.map(item => ({
                        description: item.description,
                        amount: item.amount
                    }))
                }
            },
            include: {
                items: true,
                patient: true,
            }
        });
    },

    /**
     * Get all bills with filtering and pagination
     */
    getAll: async (
        filter?: BillFilter,
        pagination?: PaginationOptions
    ): Promise<Bill[]> => {
        const { page = 1, limit = 50 } = pagination || {};
        const skip = (page - 1) * limit;

        const where: Prisma.BillWhereInput = {};

        if (filter?.patientId) {
            where.patientId = filter.patientId;
        }

        if (filter?.status) {
            where.status = filter.status;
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

        return await db.bill.findMany({
            where,
            include: {
                patient: true,
                items: true,
            },
            orderBy: { date: "desc" },
            skip,
            take: limit,
        });
    },

    /**
     * Get a single bill by ID
     */
    getById: async (id: string): Promise<Bill | null> => {
        return await db.bill.findUnique({
            where: { id },
            include: {
                patient: true,
                items: true,
            },
        });
    },

    /**
     * Update a bill (e.g., process payment)
     */
    update: async (
        id: string,
        data: Partial<Bill> & {
            addItems?: { description: string; amount: number }[];
            tax?: number;
            discount?: number;
            paymentMethod?: string;
            paidAmount?: number;
        }
    ): Promise<Bill> => {
        return await db.$transaction(async (tx) => {
            const existing = await tx.bill.findUnique({
                where: { id },
                include: { items: true },
            });

            if (!existing) {
                throw new Error("Bill not found");
            }

            const addItems = (data.addItems || [])
                .map((item) => ({
                    description: String(item.description || "").trim(),
                    amount: Number(item.amount),
                }))
                .filter((item) => item.description.length > 0 && Number.isFinite(item.amount) && item.amount > 0);

            if (addItems.length > 0) {
                await tx.billItem.createMany({
                    data: addItems.map((item) => ({
                        billId: id,
                        description: item.description,
                        amount: item.amount,
                    })),
                });
            }

            const currentSubtotal =
                existing.items.reduce((sum, item) => sum + item.amount, 0) +
                addItems.reduce((sum, item) => sum + item.amount, 0);

            const nextTax = data.tax !== undefined ? Number(data.tax) : existing.tax;
            const nextDiscount = data.discount !== undefined ? Number(data.discount) : existing.discount;
            const totalAmount = currentSubtotal + nextTax - nextDiscount;

            const nextPaidAmount = data.paidAmount !== undefined ? Number(data.paidAmount) : existing.paidAmount;
            const balanceAmount = totalAmount - nextPaidAmount;

            let status: string;
            if (nextPaidAmount === 0) {
                status = "Pending";
            } else if (balanceAmount > 0) {
                status = "PartiallyPaid";
            } else {
                status = "Paid";
            }

            return await tx.bill.update({
                where: { id },
                data: {
                    subtotal: currentSubtotal,
                    tax: nextTax,
                    discount: nextDiscount,
                    totalAmount,
                    paidAmount: nextPaidAmount,
                    balanceAmount,
                    status,
                    paymentMethod: data.paymentMethod || existing.paymentMethod,
                    paidAt: status === "Paid" ? new Date() : null,
                },
                include: {
                    patient: true,
                    items: true,
                },
            });
        });
    },

    /**
     * Get total revenue
     */
    getTotalRevenue: async (filter?: { startDate?: Date; endDate?: Date }): Promise<number> => {
        const where: Prisma.BillWhereInput = {
            status: { in: ["Paid", "PartiallyPaid"] },
        };

        if (filter?.startDate || filter?.endDate) {
            where.date = {};
            if (filter.startDate) {
                where.date.gte = filter.startDate;
            }
            if (filter.endDate) {
                where.date.lte = filter.endDate;
            }
        }

        const result = await db.bill.aggregate({
            where,
            _sum: {
                paidAmount: true,
            },
        });

        return result._sum.paidAmount || 0;
    },

    /**
     * Get pending bills count
     */
    getPendingCount: async (): Promise<number> => {
        return await db.bill.count({
            where: {
                status: { in: ["Pending", "PartiallyPaid"] },
            },
        });
    },
};
