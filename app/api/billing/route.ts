import { NextRequest, NextResponse } from "next/server";
import { billingService } from "@/services/billing-service";
import { requireAnyPermission, validateRequestBody, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { createBillSchema, type CreateBillInput } from "@/lib/validation";

const MAX_PAGE_LIMIT = 100;

export async function GET(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["billing:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { searchParams } = new URL(request.url);
        const patientId = searchParams.get("patientId") || undefined;
        const status = searchParams.get("status") || undefined;
        const startDate = searchParams.get("startDate");
        const endDate = searchParams.get("endDate");
        const page = searchParams.get("page");
        const limit = searchParams.get("limit");

        const filter: Record<string, unknown> = { patientId, status };

        if (startDate) {
            const parsedStart = new Date(startDate);
            if (!isNaN(parsedStart.getTime())) filter.startDate = parsedStart;
        }
        if (endDate) {
            const parsedEnd = new Date(endDate);
            if (!isNaN(parsedEnd.getTime())) filter.endDate = parsedEnd;
        }

        const pagination = {
            page: Math.max(1, page ? parseInt(page, 10) : 1),
            limit: Math.min(MAX_PAGE_LIMIT, Math.max(1, limit ? parseInt(limit, 10) : 50)),
        };

        const bills = await billingService.getAll(filter as Parameters<typeof billingService.getAll>[0], pagination);
        return NextResponse.json(bills);
    } catch (error) {
        console.error("Get bills error:", error);
        return NextResponse.json({ error: "Failed to fetch bills" }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["billing:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    // Use Zod for consistent, type-safe validation
    const validation = await validateRequestBody<CreateBillInput>(request, createBillSchema);
    if (!validation.success) {
        return validation.response;
    }

    try {
        const { patientId, encounterId, items, tax, discount, paymentMethod, paidAmount } = validation.data;

        const bill = await billingService.create({
            patientId,
            encounterId: encounterId ?? "",
            items,
            tax,
            discount,
            paymentMethod,
            paidAmount: paidAmount ?? 0,
        });

        // Create audit log
        await db.auditLog.create({
            data: {
                userId: authResult.user.id,
                action: "CREATE",
                entityType: "Bill",
                entityId: bill.id,
                changes: {
                    after: {
                        patientId: bill.patientId,
                        totalAmount: bill.totalAmount,
                        status: bill.status,
                    },
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request),
            },
        });

        return NextResponse.json(bill, { status: 201 });
    } catch (error: unknown) {
        console.error("Create bill error:", error);
        // Propagate known domain/validation errors from the service layer
        if (error instanceof Error && error.message) {
            const knownPhrases = ["Bill", "Encounter", "Tax", "Discount", "Paid amount", "payment method", "active bill", "Patient does not match"];
            if (knownPhrases.some((p) => error.message.includes(p))) {
                return NextResponse.json(
                    { error: error.message },
                    { status: error.message.includes("active bill") ? 409 : 400 }
                );
            }
        }
        return NextResponse.json({ error: "Failed to create bill" }, { status: 500 });
    }
}
