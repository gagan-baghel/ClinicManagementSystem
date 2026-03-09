import { NextRequest, NextResponse } from "next/server";
import { requirePermission, validateRequestBody } from "@/lib/rbac";
import { aiConfigService } from "@/services/ai-config-service";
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
    console.error("AI config get error:", error);
    return NextResponse.json({ error: "Failed to load AI configuration" }, { status: 500 });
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
    console.error("AI config update error:", error);
    return NextResponse.json({ error: "Failed to update AI configuration" }, { status: 500 });
  }
}
