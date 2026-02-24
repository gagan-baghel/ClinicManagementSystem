import { NextRequest, NextResponse } from "next/server";
import { billingService } from "@/services/billing-service";
import { requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";
import { isPaymentMethod } from "@/lib/india";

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

        const filter: any = {
            patientId,
            status,
        };

        // Date filtering
        if (startDate) {
            filter.startDate = new Date(startDate);
        }
        if (endDate) {
            filter.endDate = new Date(endDate);
        }

        const pagination = {
            page: page ? parseInt(page) : 1,
            limit: limit ? parseInt(limit) : 50,
        };

        const bills = await billingService.getAll(filter, pagination);
        return NextResponse.json(bills);
    } catch (error) {
        console.error("Get bills error:", error);
        return NextResponse.json(
            { error: "Failed to fetch bills" },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    const authResult = await requireAnyPermission(request, ["billing:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const body = await request.json();
        const {
            patientId,
            encounterId,
            items,
            tax,
            discount,
            paymentMethod,
            paidAmount,
            dueDate
        } = body;

        // Validation
        if (!patientId || !items || !Array.isArray(items) || items.length === 0) {
            return NextResponse.json(
                { error: "Missing required fields: patientId, items (must be non-empty array)" },
                { status: 400 }
            );
        }
        if (!encounterId) {
            return NextResponse.json(
                { error: "encounterId is required. Bills must be linked to a consultation encounter." },
                { status: 400 }
            );
        }

        if (!paymentMethod) {
            return NextResponse.json(
                { error: "Missing required field: paymentMethod" },
                { status: 400 }
            );
        }

        if (!isPaymentMethod(String(paymentMethod))) {
            return NextResponse.json(
                { error: "Invalid payment method. Allowed: Cash, UPI, Card, NetBanking, Insurance" },
                { status: 400 }
            );
        }

        const bill = await billingService.create({
            patientId,
            encounterId,
            items,
            tax: Number(tax || 0),
            discount: Number(discount || 0),
            paymentMethod,
            paidAmount: Number(paidAmount || 0),
            dueDate: dueDate ? new Date(dueDate) : undefined,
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
                        status: bill.status
                    }
                },
                ipAddress: getClientIp(request),
                userAgent: getUserAgent(request)
            }
        });

        return NextResponse.json(bill, { status: 201 });
    } catch (error: any) {
        console.error("Create bill error:", error);
        if (typeof error?.message === "string" && (
            error.message.includes("Bill") ||
            error.message.includes("Encounter") ||
            error.message.includes("Tax") ||
            error.message.includes("Discount") ||
            error.message.includes("Paid amount") ||
            error.message.includes("payment method")
        )) {
            return NextResponse.json(
                { error: error.message },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Failed to create bill" },
            { status: 500 }
        );
    }
}
