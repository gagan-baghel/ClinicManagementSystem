import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";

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

        const currentSubtotal = Array.isArray(existingBill.items)
            ? existingBill.items.reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0)
            : Number(existingBill.subtotal || 0);

        const effectiveTax = tax !== undefined ? Number(tax) : Number(existingBill.tax || 0);
        const effectiveDiscount = discount !== undefined ? Number(discount) : Number(existingBill.discount || 0);
        if (!Number.isFinite(effectiveTax) || !Number.isFinite(effectiveDiscount)) {
            return NextResponse.json(
                { error: "Invalid tax or discount value" },
                { status: 400 }
            );
        }

        const projectedSubtotal =
            currentSubtotal + normalizedAddItems.reduce((sum: number, item: any) => sum + Number(item.amount), 0);
        const projectedTotal = projectedSubtotal + effectiveTax - effectiveDiscount;

        const normalizedPaymentMethod = paymentMethod.trim().toLowerCase();
        const numericPaidAmount = Number(paidAmount);
        if (
            normalizedPaymentMethod === "cash" &&
            Math.abs(numericPaidAmount - projectedTotal) > 0.01
        ) {
            return NextResponse.json(
                { error: "Cash payment must be full payment equal to total amount" },
                { status: 400 }
            );
        }

        const updated = await billingService.update(id, {
            paidAmount: numericPaidAmount,
            paymentMethod,
            tax: effectiveTax,
            discount: effectiveDiscount,
            addItems: normalizedAddItems,
        });

        return NextResponse.json(updated);
    } catch (error) {
        console.error("Update bill error:", error);
        return NextResponse.json(
            { error: "Failed to update bill" },
            { status: 500 }
        );
    }
}
