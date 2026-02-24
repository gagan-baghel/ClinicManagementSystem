import { NextRequest, NextResponse } from "next/server";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import db from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  const authResult = await requirePermission(request, "settings:write");
  if (!authResult.authorized) {
    return authResult.response;
  }

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const reason = String(body?.reason || "").trim();
    const amount = body?.amount !== undefined ? Number(body.amount) : undefined;

    if (reason.length < 3) {
      return NextResponse.json(
        { error: "Refund reason is required" },
        { status: 400 }
      );
    }

    const bill = await billingService.refundPayment(id, amount);

    await db.auditLog.create({
      data: {
        userId: authResult.user.id,
        action: "UPDATE",
        entityType: "Bill",
        entityId: bill.id,
        changes: {
          after: {
            billStatus: (bill as any).billStatus,
            paymentStatus: (bill as any).paymentStatus,
            paidAmount: bill.paidAmount,
            refundedAmount: (bill as any).refundedAmount,
            reason,
            refundAmount: amount,
          },
        },
        ipAddress: getClientIp(request),
        userAgent: getUserAgent(request),
      },
    });

    return NextResponse.json(bill);
  } catch (error: any) {
    console.error("Refund payment error:", error);
    if (typeof error?.message === "string") {
      if (
        error.message.includes("not found") ||
        error.message.includes("refund") ||
        error.message.includes("Refund")
      ) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }
    return NextResponse.json({ error: "Failed to refund payment" }, { status: 500 });
  }
}
