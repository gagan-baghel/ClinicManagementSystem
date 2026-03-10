import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission, validateRequestBody } from "@/lib/rbac";
import { clinicalAiService } from "@/services/clinical-ai-service";
import { respondToRouteError } from "@/lib/route-error";
import { patientInsightRequestSchema, type PatientInsightRequestInput } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const authResult = await requireAnyPermission(request, ["patients:read", "admissions:read", "prescriptions:read"]);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const validation = await validateRequestBody<PatientInsightRequestInput>(request, patientInsightRequestSchema);
  if (!validation.success) {
    return validation.response;
  }

  try {
    const clinicId = authResult.user.clinicId || "clinic_1";
    const insight = await clinicalAiService.generatePatientInsights({
      clinicId,
      patientId: validation.data.patientId,
      appointmentId: validation.data.appointmentId,
      admissionId: validation.data.admissionId,
      forceRefresh: validation.data.forceRefresh,
    });

    return NextResponse.json(insight);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to generate AI insight";
    const isUnavailable = message.toLowerCase().includes("not configured") || message.toLowerCase().includes("disabled");

    if (isUnavailable) {
      return NextResponse.json({
        unavailable: true,
        message,
      });
    }

    return respondToRouteError(error, {
      context: "Patient AI insight error",
      fallbackMessage: message,
    });
  }
}
