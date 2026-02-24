import { NextRequest, NextResponse } from "next/server";
import { billingService } from "@/services/billing-service";
import { requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import db from "@/lib/db";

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

        if (!paymentMethod) {
            return NextResponse.json(
                { error: "Missing required field: paymentMethod" },
                { status: 400 }
            );
        }

        const bill = await billingService.create({
            patientId,
            encounterId,
            items,
            tax: tax || 0,
            discount: discount || 0,
            paymentMethod,
            paidAmount: paidAmount || 0,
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
    } catch (error) {
        console.error("Create bill error:", error);
        return NextResponse.json(
            { error: "Failed to create bill" },
            { status: 500 }
        );
    }
}
