import { NextRequest, NextResponse } from "next/server";
import { requirePermission, validateRequestBody } from "@/lib/rbac";
import { admissionService } from "@/services/admission-service";
import { createAdmissionSchema, type CreateAdmissionInput } from "@/lib/validation";
import db from "@/lib/db";

export async function GET(request: NextRequest) {
  const authResult = await requirePermission(request, "admissions:read");
  if (!authResult.authorized) {
    return authResult.response;
  }

  try {
    const { searchParams } = new URL(request.url);
    const clinicId = authResult.user.clinicId || "clinic_1";
    const search = searchParams.get("search") || undefined;
    const status = searchParams.get("status") || "all";
    const severity = searchParams.get("severity") || "all";
    const patientId = searchParams.get("patientId") || undefined;
    const doctorId =
      authResult.user.role === "doctor"
        ? authResult.user.id
        : searchParams.get("doctorId") || undefined;

    const admissions = await admissionService.getAll({
      clinicId,
      doctorId,
      patientId,
      search,
      status: status as any,
      severity: severity as any,
    });

    return NextResponse.json(admissions);
  } catch (error) {
    console.error("Admissions get error:", error);
    return NextResponse.json({ error: "Failed to fetch admissions" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authResult = await requirePermission(request, "admissions:write");
  if (!authResult.authorized) {
    return authResult.response;
  }

  const validation = await validateRequestBody<CreateAdmissionInput>(request, createAdmissionSchema);
  if (!validation.success) {
    return validation.response;
  }

  try {
    const clinicId = authResult.user.clinicId || "clinic_1";
    const data = validation.data;

    const doctor = await db.user.findFirst({
      where: {
        id: data.doctorId,
        role: "doctor",
        isActive: true,
        clinicId,
      },
      select: { id: true },
    });

    if (!doctor) {
      return NextResponse.json({ error: "Selected doctor is not available in this clinic" }, { status: 400 });
    }

    const patient = await db.patient.findUnique({
      where: { id: data.patientId },
      select: { id: true },
    });

    if (!patient) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }

    const created = await admissionService.create({
      clinicId,
      patientId: data.patientId,
      doctorId: data.doctorId,
      admittedById: authResult.user.id,
      reason: data.reason,
      symptoms: data.symptoms,
      severity: data.severity,
      roomNumber: data.roomNumber,
      bedNumber: data.bedNumber,
      monitoringFrequency: data.monitoringFrequency,
      nextCheckupAt: data.nextCheckupAt ? new Date(data.nextCheckupAt) : undefined,
      followUpDate: data.followUpDate ? new Date(data.followUpDate) : undefined,
      scheduledProcedure: data.scheduledProcedure,
      carePlan: data.carePlan,
      latestHealthUpdate: data.latestHealthUpdate,
      latestDoctorNotes: data.latestDoctorNotes,
      latestTestsSummary: data.latestTestsSummary,
      latestVitals: data.latestVitals,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    console.error("Admissions create error:", error);
    if (typeof error?.message === "string" && error.message.includes("active admission")) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Failed to create admission" }, { status: 500 });
  }
}
