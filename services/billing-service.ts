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
type DbExecutor = Prisma.TransactionClient | typeof db;

const ACTIVE_BILL_CONFLICT_MESSAGE = "An active bill already exists for this encounter";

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

function isUniqueConstraintError(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isWriteConflictError(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

function buildEncounterBillingKey(encounterId: string) {
    return `encounter:${encounterId}`;
}

async function acquireEncounterBillingLock(executor: DbExecutor, encounterId: string) {
    try {
        await executor.encounterBillingLock.create({
            data: {
                key: buildEncounterBillingKey(encounterId),
            },
        });
    } catch (error) {
        if (isUniqueConstraintError(error) || isWriteConflictError(error)) {
            throw new Error(ACTIVE_BILL_CONFLICT_MESSAGE);
        }
        throw error;
    }
}

async function releaseEncounterBillingLock(executor: DbExecutor, encounterId: string) {
    await executor.encounterBillingLock.deleteMany({
        where: {
            key: buildEncounterBillingKey(encounterId),
        },
    });
}

async function findActiveBillByEncounter(executor: DbExecutor, encounterId: string) {
    return executor.bill.findFirst({
        where: {
            encounterId,
            billStatus: { not: "VOID" },
        },
        include: {
            items: true,
            patient: true,
        },
    });
}

async function hasActiveBillForEncounter(executor: DbExecutor, encounterId: string) {
    return executor.bill.findFirst({
        where: {
            encounterId,
            billStatus: { not: "VOID" },
        },
        select: {
            id: true,
        },
    });
}

async function buildDraftBillLineItem(executor: DbExecutor, appointmentType: string) {
    const serviceCandidates = await executor.service.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
    });

    const normalizedType = (appointmentType || "consultation").toLowerCase();
    const matchedService =
        serviceCandidates.find((service) => service.name.toLowerCase().includes(normalizedType)) ||
        serviceCandidates.find((service) => service.name.toLowerCase().includes("consult"));

    const fallbackAmount = 500;

    return {
        description: matchedService?.name || appointmentType || "Consultation",
        amount: matchedService?.price ?? fallbackAmount,
    };
}

export const billingService = {
    ensureDraftForEncounter: async (data: {
        patientId: string;
        encounterId: string;
        appointmentType: string;
    }) => {
        const existing = await findActiveBillByEncounter(db, data.encounterId);
        if (existing) {
            return {
                bill: existing,
                created: false,
            };
        }

        try {
            return await db.$transaction(async (tx) => {
                const encounter = await tx.encounter.findUnique({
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

                const existingBill = await findActiveBillByEncounter(tx, data.encounterId);
                if (existingBill) {
                    return {
                        bill: existingBill,
                        created: false,
                    };
                }

                await acquireEncounterBillingLock(tx, data.encounterId);

                const item = await buildDraftBillLineItem(tx, data.appointmentType);
                const bill = await tx.bill.create({
                    data: {
                        patientId: data.patientId,
                        encounterId: data.encounterId,
                        subtotal: item.amount,
                        tax: 0,
                        discount: 0,
                        totalAmount: item.amount,
                        paidAmount: 0,
                        balanceAmount: item.amount,
                        status: "Pending",
                        billStatus: "DRAFT",
                        paymentStatus: "UNPAID",
                        paymentMethod: "Cash",
                        items: {
                            create: [
                                {
                                    description: item.description,
                                    amount: item.amount,
                                },
                            ],
                        },
                    },
                    include: {
                        items: true,
                        patient: true,
                    },
                });

                return {
                    bill,
                    created: true,
                };
            });
        } catch (error) {
            if (error instanceof Error && error.message === ACTIVE_BILL_CONFLICT_MESSAGE) {
                const existingBill = await findActiveBillByEncounter(db, data.encounterId);
                if (existingBill) {
                    return {
                        bill: existingBill,
                        created: false,
                    };
                }
            }
            throw error;
        }
    },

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
        const encounterId = data.encounterId;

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

        return await db.$transaction(async (tx) => {
            const encounter = await tx.encounter.findUnique({
                where: { id: encounterId },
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

            const existing = await hasActiveBillForEncounter(tx, encounterId);
            if (existing) {
                throw new Error(ACTIVE_BILL_CONFLICT_MESSAGE);
            }

            await acquireEncounterBillingLock(tx, encounterId);

            return tx.bill.create({
                data: {
                    patientId: data.patientId,
                    encounterId,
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
                throw new Error("Bill is already void");
            }

            if (existingPaymentStatus === "PAID" || existingPaymentStatus === "PARTIAL") {
                throw new Error("Refund payment before voiding this bill");
            }

            const updated = await tx.bill.update({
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

            if (existing.encounterId) {
                await releaseEncounterBillingLock(tx, existing.encounterId);
            }

            return updated;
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
