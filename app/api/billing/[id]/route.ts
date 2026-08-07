import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import { isPaymentMethod } from "@/lib/india";
import { respondToRouteError } from "@/lib/route-error";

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
        return respondToRouteError(error, {
            context: "Get bill error",
            fallbackMessage: "Failed to fetch bill",
        });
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

        // Forward tax/discount ONLY when the caller actually sent them.
        // Defaulting them to the bill's current values made every request look
        // like a structural edit to billingService.update, which refuses those
        // on a FINAL bill — so collecting the balance on a part-paid bill was
        // impossible. "Not sent" has to stay distinguishable from "changed".
        const structuralEdit: { tax?: number; discount?: number } = {};

        if (tax !== undefined) {
            const numericTax = Number(tax);
            if (!Number.isFinite(numericTax) || numericTax < 0) {
                return NextResponse.json({ error: "Invalid tax value" }, { status: 400 });
            }
            structuralEdit.tax = numericTax;
        }

        if (discount !== undefined) {
            const numericDiscount = Number(discount);
            if (!Number.isFinite(numericDiscount) || numericDiscount < 0) {
                return NextResponse.json({ error: "Invalid discount value" }, { status: 400 });
            }
            structuralEdit.discount = numericDiscount;
        }

        const numericPaidAmount = Number(paidAmount);

        const updated = await billingService.update(id, {
            paidAmount: numericPaidAmount,
            paymentMethod,
            ...structuralEdit,
            addItems: normalizedAddItems,
        });

        return NextResponse.json(updated);
    } catch (error: any) {
        return respondToRouteError(error, {
            context: "Update bill error",
            fallbackMessage: "Failed to update bill",
        });
    }
}
