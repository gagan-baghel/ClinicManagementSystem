import db from "@/lib/db";
import { Bill, Prisma } from "@prisma/client";
import { PaymentMethod, isPaymentMethod } from "@/lib/india";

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

type BillStatus = "DRAFT" | "FINAL" | "VOID";
type PaymentStatus = "UNPAID" | "PARTIAL" | "PAID" | "REFUNDED";

function toLegacyStatus(billStatus: BillStatus, paymentStatus: PaymentStatus) {
    if (billStatus === "VOID") return "Voided";
    if (paymentStatus === "PAID") return "Paid";
    if (paymentStatus === "PARTIAL") return "PartiallyPaid";
    if (paymentStatus === "REFUNDED") return "Refunded";
    return "Pending";
}

function derivePaymentStatus(totalAmount: number, paidAmount: number, refundedAmount: number): PaymentStatus {
    if (paidAmount <= 0) {
        return refundedAmount > 0 ? "REFUNDED" : "UNPAID";
    }
    if (paidAmount + 0.01 >= totalAmount) {
        return "PAID";
    }
    return "PARTIAL";
}

export const billingService = {
    create: async (data: {
        patientId: string;
        encounterId?: string;
        items: { description: string; amount: number }[];
        tax: number;
        discount: number;
        paymentMethod: PaymentMethod;
        paidAmount?: number;
        dueDate?: Date;
    }): Promise<Bill> => {
        if (!data.encounterId) {
            throw new Error("Encounter ID is required for billing");
        }

        if (!data.items || data.items.length === 0) {
            throw new Error("Bill must contain at least one item");
        }

        const normalizedItems = data.items
            .map((item) => ({
                description: String(item.description || "").trim(),
                amount: Number(item.amount),
            }))
            .filter((item) => item.description.length > 0 && Number.isFinite(item.amount) && item.amount > 0);

        if (normalizedItems.length === 0) {
            throw new Error("Bill items must have valid description and positive amount");
        }

        if (!isPaymentMethod(data.paymentMethod)) {
            throw new Error("Invalid payment method");
        }

        const encounter = await db.encounter.findUnique({
            where: { id: data.encounterId },
            select: {
                id: true,
                patientId: true,
            },
        });

        if (!encounter) {
            throw new Error("Encounter not found for billing");
        }

        if (encounter.patientId !== data.patientId) {
            throw new Error("Patient does not match encounter");
        }

        const existing = await db.bill.findFirst({
            where: {
                encounterId: data.encounterId,
                billStatus: { not: "VOID" },
            },
            select: { id: true },
        });

        if (existing) {
            throw new Error("A bill already exists for this encounter");
        }

        const subtotal = normalizedItems.reduce((sum, item) => sum + item.amount, 0);
        const tax = Number(data.tax || 0);
        const discount = Number(data.discount || 0);
        const totalAmount = subtotal + tax - discount;
        const paidAmount = Number(data.paidAmount || 0);

        if (!Number.isFinite(tax) || tax < 0) {
            throw new Error("Tax must be a non-negative number");
        }

        if (!Number.isFinite(discount) || discount < 0) {
            throw new Error("Discount must be a non-negative number");
        }

        if (totalAmount < 0) {
            throw new Error("Total amount cannot be negative");
        }

        if (!Number.isFinite(paidAmount) || paidAmount < 0) {
            throw new Error("Paid amount must be a non-negative number");
        }

        if (paidAmount - totalAmount > 0.01) {
            throw new Error("Paid amount cannot exceed total amount");
        }

        const refundedAmount = 0;
        const paymentStatus = derivePaymentStatus(totalAmount, paidAmount, refundedAmount);
        const billStatus: BillStatus = paidAmount > 0 ? "FINAL" : "DRAFT";

        return await db.bill.create({
            data: {
                patientId: data.patientId,
                encounterId: data.encounterId,
                subtotal,
                totalAmount,
                tax,
                discount,
                paidAmount,
                balanceAmount: totalAmount - paidAmount,
                status: toLegacyStatus(billStatus, paymentStatus),
                billStatus,
                paymentStatus,
                paymentMethod: data.paymentMethod,
                refundedAmount,
                paidAt: paymentStatus === "PAID" ? new Date() : null,
                dueDate: data.dueDate,
                items: {
                    create: normalizedItems.map((item) => ({
                        description: item.description,
                        amount: item.amount,
                    })),
                },
            },
            include: {
                items: true,
                patient: true,
            },
        });
    },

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
            where.OR = [
                { status: filter.status },
                { billStatus: filter.status },
                { paymentStatus: filter.status },
            ];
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

    getById: async (id: string): Promise<Bill | null> => {
        return await db.bill.findUnique({
            where: { id },
            include: {
                patient: true,
                items: true,
            },
        });
    },

    update: async (
        id: string,
        data: Partial<Bill> & {
            addItems?: { description: string; amount: number }[];
            tax?: number;
            discount?: number;
            paymentMethod?: PaymentMethod;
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

            const existingBillStatus: BillStatus =
                (existing.billStatus as BillStatus) ||
                (Number(existing.paidAmount || 0) > 0 ? "FINAL" : "DRAFT");
            const existingPaymentStatus: PaymentStatus =
                (existing.paymentStatus as PaymentStatus) ||
                derivePaymentStatus(existing.totalAmount, Number(existing.paidAmount || 0), Number(existing.refundedAmount || 0));

            if (existingBillStatus === "VOID") {
                throw new Error("Voided bill cannot be updated");
            }

            const addItems = (data.addItems || [])
                .map((item) => ({
                    description: String(item.description || "").trim(),
                    amount: Number(item.amount),
                }))
                .filter((item) => item.description.length > 0 && Number.isFinite(item.amount) && item.amount > 0);

            const hasStructuralEdit =
                addItems.length > 0 ||
                data.tax !== undefined ||
                data.discount !== undefined;

            if (existingBillStatus === "FINAL" && hasStructuralEdit) {
                throw new Error("Final bill cannot be edited. Void and reissue instead.");
            }

            const nextPaymentMethod = data.paymentMethod || (existing.paymentMethod as PaymentMethod);
            if (!isPaymentMethod(nextPaymentMethod)) {
                throw new Error("Invalid payment method");
            }

            const currentSubtotal = existing.items.reduce((sum, item) => sum + item.amount, 0);
            const nextSubtotal = currentSubtotal + addItems.reduce((sum, item) => sum + item.amount, 0);
            const nextTax = data.tax !== undefined ? Number(data.tax) : existing.tax;
            const nextDiscount = data.discount !== undefined ? Number(data.discount) : existing.discount;
            const totalAmount = nextSubtotal + nextTax - nextDiscount;

            if (!Number.isFinite(nextTax) || nextTax < 0) {
                throw new Error("Tax must be a non-negative number");
            }

            if (!Number.isFinite(nextDiscount) || nextDiscount < 0) {
                throw new Error("Discount must be a non-negative number");
            }

            if (totalAmount < 0) {
                throw new Error("Total amount cannot be negative");
            }

            const nextPaidAmount =
                data.paidAmount !== undefined ? Number(data.paidAmount) : Number(existing.paidAmount || 0);

            if (!Number.isFinite(nextPaidAmount) || nextPaidAmount < 0) {
                throw new Error("Paid amount must be a non-negative number");
            }

            if (nextPaidAmount - totalAmount > 0.01) {
                throw new Error("Paid amount cannot exceed total amount");
            }

            if (nextPaidAmount + 0.01 < Number(existing.paidAmount || 0)) {
                throw new Error("Paid amount cannot be reduced from this endpoint");
            }

            if (addItems.length > 0) {
                await tx.billItem.createMany({
                    data: addItems.map((item) => ({
                        billId: id,
                        description: item.description,
                        amount: item.amount,
                    })),
                });
            }

            const billStatus: BillStatus = nextPaidAmount > 0 ? "FINAL" : existingBillStatus;
            const paymentStatus = derivePaymentStatus(totalAmount, nextPaidAmount, Number(existing.refundedAmount || 0));

            return await tx.bill.update({
                where: { id },
                data: {
                    subtotal: nextSubtotal,
                    tax: nextTax,
                    discount: nextDiscount,
                    totalAmount,
                    paidAmount: nextPaidAmount,
                    balanceAmount: totalAmount - nextPaidAmount,
                    paymentMethod: nextPaymentMethod,
                    paymentStatus,
                    billStatus,
                    status: toLegacyStatus(billStatus, paymentStatus),
                    paidAt: paymentStatus === "PAID" ? new Date() : existingPaymentStatus === "PAID" ? existing.paidAt : null,
                },
                include: {
                    patient: true,
                    items: true,
                },
            });
        });
    },

    voidBill: async (id: string, reason: string): Promise<Bill> => {
        const voidReason = String(reason || "").trim();
        if (voidReason.length < 3) {
            throw new Error("Void reason is required");
        }

        const existing = await db.bill.findUnique({ where: { id } });
        if (!existing) {
            throw new Error("Bill not found");
        }

        const existingBillStatus: BillStatus =
            (existing.billStatus as BillStatus) ||
            (Number(existing.paidAmount || 0) > 0 ? "FINAL" : "DRAFT");
        const existingPaymentStatus: PaymentStatus =
            (existing.paymentStatus as PaymentStatus) ||
            derivePaymentStatus(existing.totalAmount, Number(existing.paidAmount || 0), Number(existing.refundedAmount || 0));

        if (existingBillStatus === "VOID") {
            throw new Error("Bill is already void");
        }

        if (existingPaymentStatus === "PAID" || existingPaymentStatus === "PARTIAL") {
            throw new Error("Refund payment before voiding this bill");
        }

        return await db.bill.update({
            where: { id },
            data: {
                billStatus: "VOID",
                status: "Voided",
                voidReason,
                voidedAt: new Date(),
            },
            include: {
                patient: true,
                items: true,
            },
        });
    },

    refundPayment: async (id: string, amount?: number): Promise<Bill> => {
        return await db.$transaction(async (tx) => {
            const existing = await tx.bill.findUnique({ where: { id } });
            if (!existing) {
                throw new Error("Bill not found");
            }

            const existingBillStatus: BillStatus =
                (existing.billStatus as BillStatus) ||
                (Number(existing.paidAmount || 0) > 0 ? "FINAL" : "DRAFT");
            const existingPaymentStatus: PaymentStatus =
                (existing.paymentStatus as PaymentStatus) ||
                derivePaymentStatus(existing.totalAmount, Number(existing.paidAmount || 0), Number(existing.refundedAmount || 0));

            if (existingBillStatus === "VOID") {
                throw new Error("Cannot refund a voided bill");
            }

            if (existingPaymentStatus !== "PAID" && existingPaymentStatus !== "PARTIAL") {
                throw new Error("No payment available to refund");
            }

            const maxRefund = Number(existing.paidAmount || 0);
            const requestedRefund = amount !== undefined ? Number(amount) : maxRefund;

            if (!Number.isFinite(requestedRefund) || requestedRefund <= 0) {
                throw new Error("Refund amount must be a positive number");
            }

            if (requestedRefund - maxRefund > 0.01) {
                throw new Error("Refund amount cannot exceed paid amount");
            }

            const nextPaidAmount = Math.max(0, maxRefund - requestedRefund);
            const nextRefunded = Number(existing.refundedAmount || 0) + requestedRefund;
            const nextPaymentStatus = derivePaymentStatus(existing.totalAmount, nextPaidAmount, nextRefunded);

            return await tx.bill.update({
                where: { id },
                data: {
                    paidAmount: nextPaidAmount,
                    refundedAmount: nextRefunded,
                    refundedAt: new Date(),
                    balanceAmount: existing.totalAmount - nextPaidAmount,
                    paymentStatus: nextPaymentStatus,
                    billStatus: "FINAL",
                    status: toLegacyStatus("FINAL", nextPaymentStatus),
                    paidAt: nextPaymentStatus === "PAID" ? existing.paidAt : null,
                },
                include: {
                    patient: true,
                    items: true,
                },
            });
        });
    },

    getTotalRevenue: async (filter?: { startDate?: Date; endDate?: Date }): Promise<number> => {
        const where: Prisma.BillWhereInput = {
            billStatus: { not: "VOID" },
            paymentStatus: { in: ["PAID", "PARTIAL"] },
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

    getPendingCount: async (): Promise<number> => {
        return await db.bill.count({
            where: {
                billStatus: { not: "VOID" },
                paymentStatus: { in: ["UNPAID", "PARTIAL"] },
            },
        });
    },
};
