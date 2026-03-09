import db from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";

export type AiConfigSummary = {
  clinicId: string;
  provider: string;
  enabled: boolean;
  model: string;
  hasApiKey: boolean;
  apiKeyLastFour: string | null;
  updatedAt: string | null;
};

const DEFAULT_MODEL = "gpt-5-mini";

export const aiConfigService = {
  async getSummary(clinicId: string): Promise<AiConfigSummary> {
    const config = await db.aiConfig.findUnique({
      where: { clinicId },
    });

    return {
      clinicId,
      provider: config?.provider || "openai",
      enabled: Boolean(config?.enabled),
      model: config?.model || DEFAULT_MODEL,
      hasApiKey: Boolean(config?.encryptedApiKey),
      apiKeyLastFour: config?.apiKeyLastFour || null,
      updatedAt: config?.updatedAt?.toISOString() || null,
    };
  },

  async upsert(input: {
    clinicId: string;
    enabled?: boolean;
    model?: string;
    apiKey?: string;
    clearApiKey?: boolean;
  }): Promise<AiConfigSummary> {
    const { clinicId, enabled, model, apiKey, clearApiKey } = input;
    const trimmedApiKey = apiKey?.trim();

    await db.aiConfig.upsert({
      where: { clinicId },
      update: {
        enabled: enabled ?? undefined,
        model: model?.trim() || undefined,
        encryptedApiKey: clearApiKey ? null : trimmedApiKey ? encryptSecret(trimmedApiKey) : undefined,
        apiKeyLastFour: clearApiKey ? null : trimmedApiKey ? trimmedApiKey.slice(-4) : undefined,
      },
      create: {
        clinicId,
        enabled: enabled ?? false,
        model: model?.trim() || DEFAULT_MODEL,
        encryptedApiKey: clearApiKey ? null : trimmedApiKey ? encryptSecret(trimmedApiKey) : undefined,
        apiKeyLastFour: clearApiKey ? null : trimmedApiKey ? trimmedApiKey.slice(-4) : undefined,
      },
    });

    return this.getSummary(clinicId);
  },

  async getRuntimeConfig(clinicId: string) {
    const config = await db.aiConfig.findUnique({
      where: { clinicId },
    });

    if (!config || !config.enabled || !config.encryptedApiKey) {
      return {
        enabled: false,
        reason: !config
          ? "AI assistant is not configured."
          : !config.enabled
            ? "AI assistant is disabled by admin."
            : "AI assistant does not have an API key configured.",
      } as const;
    }

    return {
      enabled: true,
      provider: config.provider,
      model: config.model || DEFAULT_MODEL,
      apiKey: decryptSecret(config.encryptedApiKey),
    } as const;
  },
};
