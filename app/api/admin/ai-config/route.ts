import { NextRequest, NextResponse } from "next/server";
import { requirePermission, validateRequestBody } from "@/lib/rbac";
import { aiConfigService } from "@/services/ai-config-service";
import { respondToRouteError } from "@/lib/route-error";
import { updateAiConfigSchema, type UpdateAiConfigInput } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const authResult = await requirePermission(request, "settings:read");
  if (!authResult.authorized) {
    return authResult.response;
  }

  try {
    const clinicId = authResult.user.clinicId || "clinic_1";
    const config = await aiConfigService.getSummary(clinicId);
    return NextResponse.json(config);
  } catch (error) {
    return respondToRouteError(error, {
      context: "AI config get error",
      fallbackMessage: "Failed to load AI configuration",
    });
  }
}

export async function PATCH(request: NextRequest) {
  const authResult = await requirePermission(request, "settings:write");
  if (!authResult.authorized) {
    return authResult.response;
  }

  const validation = await validateRequestBody<UpdateAiConfigInput>(request, updateAiConfigSchema);
  if (!validation.success) {
    return validation.response;
  }

  try {
    const clinicId = authResult.user.clinicId || "clinic_1";
    const data = validation.data;
    const config = await aiConfigService.upsert({
      clinicId,
      enabled: data.enabled,
      model: data.model,
      apiKey: data.apiKey,
      clearApiKey: data.clearApiKey,
    });

    return NextResponse.json(config);
  } catch (error) {
    return respondToRouteError(error, {
      context: "AI config update error",
      fallbackMessage: "Failed to update AI configuration",
    });
  }
}
