import { NextRequest, NextResponse } from "next/server";
import { requirePermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import db from "@/lib/db";
import { respondToRouteError } from "@/lib/route-error";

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

    const bill = await billingService.voidBill(id, reason);

    await db.auditLog.create({
      data: {
        clinicId: authResult.user.clinicId,
        userId: authResult.user.id,
        action: "UPDATE",
        entityType: "Bill",
        entityId: bill.id,
        changes: {
          after: {
            billStatus: (bill as any).billStatus,
            paymentStatus: (bill as any).paymentStatus,
            reason,
          },
        },
        ipAddress: getClientIp(request),
        userAgent: getUserAgent(request),
      },
    });

    return NextResponse.json(bill);
  } catch (error: any) {
    return respondToRouteError(error, {
      context: "Void bill error",
      fallbackMessage: "Failed to void bill",
    });
  }
}
