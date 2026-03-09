import { NextRequest, NextResponse } from "next/server";
import { requirePermission, validateRequestBody } from "@/lib/rbac";
import { admissionService } from "@/services/admission-service";
import { createAdmissionUpdateSchema, type CreateAdmissionUpdateInput } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  const authResult = await requirePermission(request, "admissions:write");
  if (!authResult.authorized) {
    return authResult.response;
  }

  const validation = await validateRequestBody<CreateAdmissionUpdateInput>(request, createAdmissionUpdateSchema);
  if (!validation.success) {
    return validation.response;
  }

  try {
    const clinicId = authResult.user.clinicId || "clinic_1";
    const { id } = await params;

    const existing = await admissionService.getById(id, clinicId);
    if (!existing) {
      return NextResponse.json({ error: "Admission not found" }, { status: 404 });
    }

    if (authResult.user.role === "doctor" && existing.doctorId !== authResult.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const created = await admissionService.addUpdate({
      admissionId: id,
      clinicId,
      authorId: authResult.user.id,
      authorRole: authResult.user.role,
      noteType: validation.data.noteType,
      summary: validation.data.summary,
      vitals: validation.data.vitals,
      severity: validation.data.severity,
      status: validation.data.status,
      scheduledProcedure: validation.data.scheduledProcedure,
      nextCheckupAt: validation.data.nextCheckupAt ? new Date(validation.data.nextCheckupAt) : undefined,
      followUpDate: validation.data.followUpDate ? new Date(validation.data.followUpDate) : undefined,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    console.error("Admission update create error:", error);
    if (typeof error?.message === "string" && error.message.includes("active admission")) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Failed to save admission update" }, { status: 500 });
  }
}
