import { NextRequest, NextResponse } from "next/server";
import { requirePermission, validateRequestBody } from "@/lib/rbac";
import { admissionService } from "@/services/admission-service";
import { respondToRouteError } from "@/lib/route-error";
import { updateAdmissionSchema, type UpdateAdmissionInput } from "@/lib/validation";
import db from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const authResult = await requirePermission(request, "admissions:read");
  if (!authResult.authorized) {
    return authResult.response;
  }

  try {
    const clinicId = authResult.user.clinicId || "clinic_1";
    const { id } = await params;
    const admission = await admissionService.getById(id, clinicId);

    if (!admission) {
      return NextResponse.json({ error: "Admission not found" }, { status: 404 });
    }

    if (authResult.user.role === "doctor" && admission.doctorId !== authResult.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json(admission);
  } catch (error) {
    return respondToRouteError(error, {
      context: "Admission get by id error",
      fallbackMessage: "Failed to fetch admission",
    });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const authResult = await requirePermission(request, "admissions:write");
  if (!authResult.authorized) {
    return authResult.response;
  }

  const validation = await validateRequestBody<UpdateAdmissionInput>(request, updateAdmissionSchema);
  if (!validation.success) {
    return validation.response;
  }

  try {
    const clinicId = authResult.user.clinicId || "clinic_1";
    const { id } = await params;
    const data = validation.data;

    const existing = await admissionService.getById(id, clinicId);
    if (!existing) {
      return NextResponse.json({ error: "Admission not found" }, { status: 404 });
    }

    if (authResult.user.role === "doctor" && existing.doctorId !== authResult.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (data.doctorId && data.doctorId !== existing.doctorId) {
      const doctor = await db.user.findFirst({
        where: {
          id: data.doctorId,
          clinicId,
          role: "doctor",
          isActive: true,
        },
        select: { id: true },
      });

      if (!doctor) {
        return NextResponse.json({ error: "Selected doctor is not available in this clinic" }, { status: 400 });
      }
    }

    await admissionService.update(id, clinicId, {
      doctorId: data.doctorId,
      status: data.status,
      severity: data.severity,
      reason: data.reason,
      symptoms: data.symptoms,
      roomNumber: data.roomNumber ?? undefined,
      bedNumber: data.bedNumber ?? undefined,
      monitoringFrequency: data.monitoringFrequency ?? undefined,
      nextCheckupAt: data.nextCheckupAt ? new Date(data.nextCheckupAt) : undefined,
      followUpDate: data.followUpDate ? new Date(data.followUpDate) : undefined,
      scheduledProcedure: data.scheduledProcedure ?? undefined,
      carePlan: data.carePlan ?? undefined,
      latestHealthUpdate: data.latestHealthUpdate ?? undefined,
      latestDoctorNotes: data.latestDoctorNotes ?? undefined,
      latestTestsSummary: data.latestTestsSummary ?? undefined,
      latestVitals: data.latestVitals ?? undefined,
      dischargedAt: data.status === "Discharged" ? new Date() : undefined,
    });

    const updated = await admissionService.getById(id, clinicId);
    return NextResponse.json(updated);
  } catch (error: any) {
    return respondToRouteError(error, {
      context: "Admission update error",
      fallbackMessage: "Failed to update admission",
    });
  }
}
