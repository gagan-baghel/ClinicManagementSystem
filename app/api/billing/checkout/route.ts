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

    const { bill, created } = await billingService.ensureDraftForEncounter({
      patientId: appointment.patientId,
      encounterId,
      appointmentType: appointment.type || "Consultation",
    });

    if (created) {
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
    }

    return NextResponse.json({ bill, created }, { status: created ? 201 : 200 });
  } catch (error: any) {
    console.error("Billing checkout error:", error);
    if (typeof error?.message === "string" && (
      error.message.includes("active bill") ||
      error.message.includes("Encounter") ||
      error.message.includes("Patient does not match")
    )) {
      return NextResponse.json({ error: error.message }, { status: error.message.includes("active bill") ? 409 : 400 });
    }
    return NextResponse.json({ error: "Failed to create checkout bill" }, { status: 500 });
  }
}
