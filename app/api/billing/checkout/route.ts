import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission, getClientIp, getUserAgent } from "@/lib/rbac";
import { billingService } from "@/services/billing-service";
import db from "@/lib/db";

function isObjectId(value: string) {
  return /^[a-fA-F0-9]{24}$/.test(value);
}

export async function POST(request: NextRequest) {
  const authResult = await requireAnyPermission(request, ["billing:write"]);
  if (!authResult.authorized) {
    return authResult.response;
  }

  try {
    const body = await request.json();
    const appointmentId = body?.appointmentId as string;

    if (!appointmentId || !isObjectId(appointmentId)) {
      return NextResponse.json({ error: "Valid appointmentId is required" }, { status: 400 });
    }

    const appointment = await db.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        patient: true,
        encounter: true,
      },
    });

    if (!appointment) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
    }

    if (!appointment.patientId) {
      return NextResponse.json({ error: "Appointment has no patient" }, { status: 400 });
    }

    const encounterId = appointment.encounter?.id;
    if (!encounterId) {
      return NextResponse.json(
        { error: "Consultation encounter not found. Start and complete consultation before checkout." },
        { status: 400 }
      );
    }

    if (appointment.status !== "Completed") {
      return NextResponse.json(
        { error: "Checkout is available after consultation is marked completed." },
        { status: 400 }
      );
    }

    const existingBill = await db.bill.findFirst({
      where: {
        encounterId,
        billStatus: { not: "VOID" },
      },
      include: { items: true, patient: true },
    });

    if (existingBill) {
      return NextResponse.json({ bill: existingBill, created: false });
    }

    const serviceCandidates = await db.service.findMany({ where: { active: true }, orderBy: { name: "asc" } });
    const normalizedType = (appointment.type || "consultation").toLowerCase();

    const matchedService =
      serviceCandidates.find((s) => s.name.toLowerCase().includes(normalizedType)) ||
      serviceCandidates.find((s) => s.name.toLowerCase().includes("consult"));

    const fallbackAmount = 500;
    const itemDescription = matchedService
      ? matchedService.name
      : `${appointment.type || "Consultation"}`;

    const bill = await billingService.create({
      patientId: appointment.patientId,
      encounterId,
      items: [
        {
          description: itemDescription,
          amount: matchedService?.price ?? fallbackAmount,
        },
      ],
      tax: 0,
      discount: 0,
      paymentMethod: "Cash",
      paidAmount: 0,
    });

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
            sourceAppointmentId: appointmentId,
            autoDraft: true,
          },
        },
        ipAddress: getClientIp(request),
        userAgent: getUserAgent(request),
      },
    });

    return NextResponse.json({ bill, created: true }, { status: 201 });
  } catch (error) {
    console.error("Billing checkout error:", error);
    return NextResponse.json({ error: "Failed to create checkout bill" }, { status: 500 });
  }
}
