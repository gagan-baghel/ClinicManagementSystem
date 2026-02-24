import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import { isPaymentMethod } from "@/lib/india";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
    const authResult = await requireAnyPermission(request, ["billing:read"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const bill = await billingService.getById(id);

        if (!bill) {
            return NextResponse.json(
                { error: "Bill not found" },
                { status: 404 }
            );
        }

        return NextResponse.json(bill);
    } catch (error) {
        console.error("Get bill error:", error);
        return NextResponse.json(
            { error: "Failed to fetch bill" },
            { status: 500 }
        );
    }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
    const authResult = await requireAnyPermission(request, ["billing:write"]);
    if (!authResult.authorized) {
        return authResult.response;
    }

    try {
        const { id } = await params;
        const body = await request.json();
        const { paidAmount, paymentMethod, tax, discount, addItems } = body;

        if (paidAmount === undefined || paidAmount === null || Number.isNaN(Number(paidAmount))) {
            return NextResponse.json(
                { error: "Valid paidAmount is required" },
                { status: 400 }
            );
        }

        if (!paymentMethod || typeof paymentMethod !== "string") {
            return NextResponse.json(
                { error: "paymentMethod is required" },
                { status: 400 }
            );
        }

        if (!isPaymentMethod(paymentMethod)) {
            return NextResponse.json(
                { error: "Invalid payment method. Allowed: Cash, UPI, Card, NetBanking, Insurance" },
                { status: 400 }
            );
        }

        const existingBill = await billingService.getById(id) as any;
        if (!existingBill) {
            return NextResponse.json(
                { error: "Bill not found" },
                { status: 404 }
            );
        }

        const normalizedAddItems = Array.isArray(addItems)
            ? addItems
                .map((item: any) => ({
                    description: String(item?.description || "").trim(),
                    amount: Number(item?.amount),
                }))
                .filter((item: any) => item.description.length > 0 && Number.isFinite(item.amount) && item.amount > 0)
            : [];

        const effectiveTax = tax !== undefined ? Number(tax) : Number(existingBill.tax || 0);
        const effectiveDiscount = discount !== undefined ? Number(discount) : Number(existingBill.discount || 0);
        if (!Number.isFinite(effectiveTax) || !Number.isFinite(effectiveDiscount)) {
            return NextResponse.json(
                { error: "Invalid tax or discount value" },
                { status: 400 }
            );
        }

        const numericPaidAmount = Number(paidAmount);

        const updated = await billingService.update(id, {
            paidAmount: numericPaidAmount,
            paymentMethod,
            tax: effectiveTax,
            discount: effectiveDiscount,
            addItems: normalizedAddItems,
        });

        return NextResponse.json(updated);
    } catch (error: any) {
        console.error("Update bill error:", error);
        if (typeof error?.message === "string" && (
            error.message.includes("Bill") ||
            error.message.includes("Tax") ||
            error.message.includes("Discount") ||
            error.message.includes("Paid amount") ||
            error.message.includes("payment method") ||
            error.message.includes("Final bill") ||
            error.message.includes("Voided bill")
        )) {
            return NextResponse.json(
                { error: error.message },
                { status: 400 }
            );
        }
        return NextResponse.json(
            { error: "Failed to update bill" },
            { status: 500 }
        );
    }
}
