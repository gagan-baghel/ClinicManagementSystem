import { z } from "zod";
import db from "@/lib/db";
import { aiConfigService } from "@/services/ai-config-service";

const insightSchema = z.object({
  advisoryNotice: z.string().min(1),
  triageLevel: z.enum(["critical", "moderate", "stable"]),
  clinicalSummary: z.string().min(1),
  workingDiagnosis: z.string().min(1),
  confidenceNote: z.string().min(1),
  possibleIssues: z.array(z.object({
    issue: z.string().min(1),
    likelihood: z.enum(["high", "medium", "low"]),
    reasoning: z.string().min(1),
  })).max(6),
  potentialCauses: z.array(z.object({
    cause: z.string().min(1),
    reasoning: z.string().min(1),
  })).max(6),
  riskIndicators: z.array(z.string()).max(10),
  redFlags: z.array(z.string()).max(8),
  recommendedNextSteps: z.array(z.object({
    step: z.string().min(1),
    priority: z.enum(["immediate", "soon", "routine"]),
    reasoning: z.string().min(1),
  })).max(8),
  suggestedOrders: z.array(z.object({
    order: z.string().min(1),
    priority: z.enum(["immediate", "soon", "routine"]),
    reasoning: z.string().min(1),
  })).max(8),
  doctorChecklist: z.array(z.string()).max(8),
  questionsForDoctor: z.array(z.string()).max(8),
  missingData: z.array(z.string()).max(8),
  draftAssessment: z.object({
    chiefComplaint: z.string().min(1),
    diagnosis: z.string().min(1),
    treatmentPlan: z.string().min(1),
    chartNote: z.string().min(1),
    patientInstructions: z.string().min(1),
    followUpSuggestion: z.string().min(1),
  }),
});

export type ClinicalInsightResult = z.infer<typeof insightSchema> & {
  generatedAt: string;
  model: string;
  source: "openai";
  cacheKey: string;
};

type InsightRequest = {
  clinicId: string;
  patientId: string;
  appointmentId?: string;
  admissionId?: string;
  forceRefresh?: boolean;
};

const insightCache = new Map<string, { expiresAt: number; payload: ClinicalInsightResult }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function buildCacheKey(input: {
  patientId: string;
  appointmentUpdatedAt?: Date | null;
  patientUpdatedAt?: Date | null;
  latestEncounterAt?: Date | null;
  latestPrescriptionAt?: Date | null;
  latestAdmissionAt?: Date | null;
  latestAdmissionUpdateAt?: Date | null;
}) {
  return [
    input.patientId,
    input.patientUpdatedAt?.toISOString() || "none",
    input.appointmentUpdatedAt?.toISOString() || "none",
    input.latestEncounterAt?.toISOString() || "none",
    input.latestPrescriptionAt?.toISOString() || "none",
    input.latestAdmissionAt?.toISOString() || "none",
    input.latestAdmissionUpdateAt?.toISOString() || "none",
  ].join(":");
}

function splitOutputLines(value?: string | null) {
  if (!value) return [];
  return value
    .split(/\n|,/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function stringifyJson(value: unknown) {
  if (!value) return null;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

function extractResponseText(payload: any): string {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text;
  }

  const parts = Array.isArray(payload?.output) ? payload.output : [];
  const text = parts
    .flatMap((part: any) => Array.isArray(part?.content) ? part.content : [])
    .map((content: any) => content?.text || content?.output_text || "")
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("AI response did not contain text output.");
  }

  return text;
}

async function fetchClinicalContext(input: InsightRequest) {
  const patient = await db.patient.findUnique({
    where: { id: input.patientId },
    include: {
      appointments: {
        orderBy: { date: "desc" },
        take: 8,
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      encounters: {
        orderBy: { encounterDate: "desc" },
        take: 8,
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
            },
          },
          appointment: {
            select: {
              id: true,
              date: true,
              time: true,
              reason: true,
              status: true,
              type: true,
            },
          },
          prescription: {
            include: {
              items: true,
            },
          },
        },
      },
      prescriptions: {
        orderBy: { date: "desc" },
        take: 8,
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
            },
          },
          items: true,
        },
      },
      admissions: {
        orderBy: { updatedAt: "desc" },
        take: input.admissionId ? 5 : 3,
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
            },
          },
          updates: {
            orderBy: { createdAt: "desc" },
            take: 6,
            include: {
              author: {
                select: {
                  id: true,
                  name: true,
                  role: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!patient) {
    throw new Error("Patient not found");
  }

  const appointment = input.appointmentId
    ? await db.appointment.findUnique({
        where: { id: input.appointmentId },
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
            },
          },
          encounter: {
            include: {
              prescription: {
                include: {
                  items: true,
                },
              },
            },
          },
        },
      })
    : null;

  const admission = input.admissionId
    ? patient.admissions.find((entry) => entry.id === input.admissionId) || null
    : patient.admissions[0] || null;

  const latestEncounter = patient.encounters[0] || null;
  const latestPrescription = patient.prescriptions[0] || null;
  const latestAdmissionUpdate = admission?.updates?.[0] || null;

  const currentSymptoms = Array.from(
    new Set([
      ...(admission?.symptoms || []),
      ...(appointment?.reason ? [appointment.reason] : []),
      ...(latestEncounter?.chiefComplaint ? splitOutputLines(latestEncounter.chiefComplaint) : []),
    ]),
  ).slice(0, 8);

  const diagnosisHistory = Array.from(
    new Set(
      [
        ...patient.encounters.map((entry) => entry.diagnosis).filter(Boolean),
        ...patient.prescriptions.map((entry) => entry.diagnosis).filter(Boolean),
      ].map((entry) => String(entry).trim()),
    ),
  ).slice(0, 8);

  const medicationHistory = Array.from(
    new Set(
      patient.prescriptions
        .flatMap((entry) => entry.items || [])
        .map((item) => item.medicine)
        .filter(Boolean)
        .map((entry) => String(entry).trim()),
    ),
  ).slice(0, 12);

  const doctorNotes = [
    latestEncounter?.notes,
    latestEncounter?.treatment,
    latestEncounter?.examination,
    admission?.latestDoctorNotes,
    admission?.latestHealthUpdate,
    admission?.latestTestsSummary,
    ...((admission?.updates || []).map((entry) => entry.summary)),
  ].filter(Boolean).slice(0, 10);

  return {
    patient,
    appointment,
    admission,
    latestEncounter,
    latestPrescription,
    latestAdmissionUpdate,
    payload: {
      patient: {
        id: patient.id,
        name: patient.name,
        age: patient.age,
        gender: patient.gender,
        bloodGroup: patient.bloodGroup,
        allergies: patient.allergies || [],
        status: patient.status,
        notes: patient.notes,
        emergencyContact: patient.emergencyContact || null,
      },
      currentReviewContext: {
        appointmentId: appointment?.id || null,
        appointmentReason: appointment?.reason || null,
        appointmentStatus: appointment?.status || null,
        appointmentType: appointment?.type || null,
        appointmentTime: appointment?.time || null,
      },
      activeAdmission: admission
        ? {
            id: admission.id,
            status: admission.status,
            severity: admission.severity,
            reason: admission.reason,
            symptoms: admission.symptoms,
            monitoringFrequency: admission.monitoringFrequency,
            nextCheckupAt: admission.nextCheckupAt,
            followUpDate: admission.followUpDate,
            scheduledProcedure: admission.scheduledProcedure,
            latestHealthUpdate: admission.latestHealthUpdate,
            latestDoctorNotes: admission.latestDoctorNotes,
            latestTestsSummary: admission.latestTestsSummary,
            latestVitals: admission.latestVitals,
            admittedAt: admission.admittedAt,
            updates: admission.updates.map((entry) => ({
              noteType: entry.noteType,
              summary: entry.summary,
              vitals: entry.vitals,
              severity: entry.severity,
              status: entry.status,
              scheduledProcedure: entry.scheduledProcedure,
              nextCheckupAt: entry.nextCheckupAt,
              followUpDate: entry.followUpDate,
              createdAt: entry.createdAt,
              author: entry.author?.name || entry.authorRole || "Unknown",
            })),
          }
        : null,
      currentSymptoms,
      latestVitals: admission?.latestVitals || latestAdmissionUpdate?.vitals || latestEncounter?.vitalSigns || null,
      latestEncounter: latestEncounter
        ? {
            date: latestEncounter.encounterDate,
            chiefComplaint: latestEncounter.chiefComplaint,
            diagnosis: latestEncounter.diagnosis,
            examination: latestEncounter.examination,
            treatment: latestEncounter.treatment,
            notes: latestEncounter.notes,
          }
        : null,
      previousDiagnoses: diagnosisHistory,
      previousMedications: medicationHistory,
      doctorNotes,
      recentPrescriptions: patient.prescriptions.slice(0, 5).map((entry) => ({
        date: entry.date,
        diagnosis: entry.diagnosis,
        instructions: entry.instructions,
        pharmacyNotes: entry.pharmacyNotes,
        followUpDate: entry.followUpDate,
        medicines: entry.items.map((item) => ({
          medicine: item.medicine,
          dosage: item.dosage,
          frequency: item.frequency,
          duration: item.duration,
        })),
      })),
      recentEncounters: patient.encounters.slice(0, 5).map((entry) => ({
        date: entry.encounterDate,
        chiefComplaint: entry.chiefComplaint,
        diagnosis: entry.diagnosis,
        examination: entry.examination,
        treatment: entry.treatment,
        notes: entry.notes,
        vitals: entry.vitalSigns,
      })),
      availableGaps: [
        !admission?.latestTestsSummary ? "No structured test report summary is currently available." : null,
        !admission?.latestVitals && !latestEncounter?.vitalSigns ? "Latest vitals are missing." : null,
        diagnosisHistory.length === 0 ? "No prior diagnosis history is recorded." : null,
      ].filter(Boolean),
    },
    cacheKey: buildCacheKey({
      patientId: patient.id,
      patientUpdatedAt: patient.updatedAt,
      appointmentUpdatedAt: appointment?.updatedAt || null,
      latestEncounterAt: latestEncounter?.updatedAt || latestEncounter?.encounterDate || null,
      latestPrescriptionAt: latestPrescription?.updatedAt || latestPrescription?.date || null,
      latestAdmissionAt: admission?.updatedAt || null,
      latestAdmissionUpdateAt: latestAdmissionUpdate?.createdAt || null,
    }),
  };
}

async function callOpenAiForInsights(input: {
  apiKey: string;
  model: string;
  clinicalContext: Record<string, unknown>;
}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model,
        input: [
          {
            role: "system",
            content: [
              {
                type: "input_text",
                text:
                  "You are a clinical decision support assistant. Produce structured advisory insights only. Never present a diagnosis as final. Always tell the doctor to confirm clinical decisions. Base suggestions only on the provided context, note uncertainty, and keep output concise, medically cautious, and optimized to reduce chart-review and documentation effort for the doctor.",
              },
            ],
          },
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text:
                  "Review this patient context and return an advisory-only structured doctor briefing. Include a triage level, a likely working diagnosis that must still be confirmed by the doctor, a confidence note, possible issues, likely causes, risk indicators, red flags, suggested orders/tests, recommended next steps, missing data, questions for the doctor, and a concise draft assessment the doctor can edit directly into the chart. Keep it practical for a real clinic workflow and reduce documentation effort.\n\nClinical context:\n" +
                  JSON.stringify(input.clinicalContext, null, 2),
              },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "clinical_advisory_insights",
            schema: {
              type: "object",
              additionalProperties: false,
              properties: {
                advisoryNotice: { type: "string" },
                triageLevel: { type: "string", enum: ["critical", "moderate", "stable"] },
                clinicalSummary: { type: "string" },
                workingDiagnosis: { type: "string" },
                confidenceNote: { type: "string" },
                possibleIssues: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      issue: { type: "string" },
                      likelihood: { type: "string", enum: ["high", "medium", "low"] },
                      reasoning: { type: "string" },
                    },
                    required: ["issue", "likelihood", "reasoning"],
                  },
                },
                potentialCauses: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      cause: { type: "string" },
                      reasoning: { type: "string" },
                    },
                    required: ["cause", "reasoning"],
                  },
                },
                riskIndicators: {
                  type: "array",
                  items: { type: "string" },
                },
                redFlags: {
                  type: "array",
                  items: { type: "string" },
                },
                recommendedNextSteps: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      step: { type: "string" },
                      priority: { type: "string", enum: ["immediate", "soon", "routine"] },
                      reasoning: { type: "string" },
                    },
                    required: ["step", "priority", "reasoning"],
                  },
                },
                suggestedOrders: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      order: { type: "string" },
                      priority: { type: "string", enum: ["immediate", "soon", "routine"] },
                      reasoning: { type: "string" },
                    },
                    required: ["order", "priority", "reasoning"],
                  },
                },
                doctorChecklist: {
                  type: "array",
                  items: { type: "string" },
                },
                questionsForDoctor: {
                  type: "array",
                  items: { type: "string" },
                },
                missingData: {
                  type: "array",
                  items: { type: "string" },
                },
                draftAssessment: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    chiefComplaint: { type: "string" },
                    diagnosis: { type: "string" },
                    treatmentPlan: { type: "string" },
                    chartNote: { type: "string" },
                    patientInstructions: { type: "string" },
                    followUpSuggestion: { type: "string" },
                  },
                  required: [
                    "chiefComplaint",
                    "diagnosis",
                    "treatmentPlan",
                    "chartNote",
                    "patientInstructions",
                    "followUpSuggestion",
                  ],
                },
              },
              required: [
                "advisoryNotice",
                "triageLevel",
                "clinicalSummary",
                "workingDiagnosis",
                "confidenceNote",
                "possibleIssues",
                "potentialCauses",
                "riskIndicators",
                "redFlags",
                "recommendedNextSteps",
                "suggestedOrders",
                "doctorChecklist",
                "questionsForDoctor",
                "missingData",
                "draftAssessment",
              ],
            },
          },
        },
      }),
      signal: controller.signal,
    });

    const payload = await response.json();

    if (!response.ok) {
      const message = payload?.error?.message || payload?.message || "OpenAI request failed.";
      throw new Error(message);
    }

    const content = extractResponseText(payload);
    return insightSchema.parse(JSON.parse(content));
  } finally {
    clearTimeout(timeout);
  }
}

export const clinicalAiService = {
  async generatePatientInsights(request: InsightRequest): Promise<ClinicalInsightResult> {
    const runtimeConfig = await aiConfigService.getRuntimeConfig(request.clinicId);
    if (!runtimeConfig.enabled) {
      throw new Error(runtimeConfig.reason);
    }

    const context = await fetchClinicalContext(request);
    if (!request.forceRefresh) {
      const cached = insightCache.get(context.cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.payload;
      }
    }

    const insight = await callOpenAiForInsights({
      apiKey: runtimeConfig.apiKey,
      model: runtimeConfig.model,
      clinicalContext: {
        ...context.payload,
        vitalsJson: stringifyJson(context.payload.latestVitals),
      },
    });

    const payload: ClinicalInsightResult = {
      ...insight,
      generatedAt: new Date().toISOString(),
      model: runtimeConfig.model,
      source: "openai",
      cacheKey: context.cacheKey,
    };

    insightCache.set(context.cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });

    return payload;
  },
};
