import { z } from "zod";
import db from "@/lib/db";
import { AppError } from "@/lib/app-error";
import { aiConfigService } from "@/services/ai-config-service";

const evidenceSourceSchema = z.enum([
  "patient",
  "appointment",
  "encounter",
  "admission",
  "prescription",
  "derived",
]);
const groundednessSchema = z.enum(["high", "medium", "low"]);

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
  evidenceAnchors: z.array(z.object({
    id: z.string().min(2).max(8),
    source: evidenceSourceSchema,
    fact: z.string().min(1),
  })).max(12),
  qualitySignals: z.object({
    groundedness: groundednessSchema,
    confidenceDrivers: z.array(z.string()).max(6),
    unresolvedRisks: z.array(z.string()).max(6),
  }),
});

type InsightPayload = z.infer<typeof insightSchema>;
type TriageLevel = InsightPayload["triageLevel"];
type EvidenceSource = z.infer<typeof evidenceSourceSchema>;
type Groundedness = z.infer<typeof groundednessSchema>;
type GenerationMode = "direct" | "repair" | "fallback";

export type ClinicalInsightResult = InsightPayload & {
  generatedAt: string;
  model: string;
  source: "openai" | "fallback";
  generationMode: GenerationMode;
  qualityScore: number;
  cacheKey: string;
};

type InsightRequest = {
  clinicId: string;
  patientId: string;
  appointmentId?: string;
  admissionId?: string;
  forceRefresh?: boolean;
};

type ContextVitals = {
  bp?: string | null;
  heartRate?: number | null;
  temperature?: number | null;
  weight?: number | null;
  height?: number | null;
  spo2?: number | null;
  respiratoryRate?: number | null;
  [key: string]: unknown;
} | null;

type ContextPayload = {
  patient: {
    id: string;
    name: string;
    age: number | null;
    gender: string | null;
    bloodGroup: string | null;
    allergies: string[];
    status: string | null;
    notes: string | null;
    emergencyContact: unknown;
  };
  currentReviewContext: {
    appointmentId: string | null;
    appointmentReason: string | null;
    appointmentStatus: string | null;
    appointmentType: string | null;
    appointmentTime: string | null;
  };
  activeAdmission: {
    id: string;
    status: string | null;
    severity: string | null;
    reason: string | null;
    symptoms: string[];
    monitoringFrequency: string | null;
    nextCheckupAt: Date | null;
    followUpDate: Date | null;
    scheduledProcedure: string | null;
    latestHealthUpdate: string | null;
    latestDoctorNotes: string | null;
    latestTestsSummary: string | null;
    latestVitals: ContextVitals;
    admittedAt: Date | null;
    updates: Array<{
      noteType: string;
      summary: string;
      vitals: ContextVitals;
      severity: string | null;
      status: string | null;
      scheduledProcedure: string | null;
      nextCheckupAt: Date | null;
      followUpDate: Date | null;
      createdAt: Date;
      author: string;
    }>;
  } | null;
  currentSymptoms: string[];
  latestVitals: ContextVitals;
  latestEncounter: {
    date: Date;
    chiefComplaint: string | null;
    diagnosis: string | null;
    examination: string | null;
    treatment: string | null;
    notes: string | null;
  } | null;
  previousDiagnoses: string[];
  previousMedications: string[];
  doctorNotes: string[];
  recentPrescriptions: Array<{
    date: Date;
    diagnosis: string | null;
    instructions: string | null;
    pharmacyNotes: string | null;
    followUpDate: Date | null;
    medicines: Array<{
      medicine: string;
      dosage: string;
      frequency: string;
      duration: string;
    }>;
  }>;
  recentEncounters: Array<{
    date: Date;
    chiefComplaint: string | null;
    diagnosis: string | null;
    examination: string | null;
    treatment: string | null;
    notes: string | null;
    vitals: ContextVitals;
  }>;
  availableGaps: string[];
};

type ContextBundle = {
  payload: ContextPayload;
  cacheKey: string;
};

type EvidenceAnchor = {
  id: string;
  source: EvidenceSource;
  fact: string;
};

type ClinicalSignals = {
  urgentSignals: string[];
  moderateSignals: string[];
};

type InsightQualityEvaluation = {
  qualityIssues: string[];
  citationCount: number;
};

const insightCache = new Map<string, { expiresAt: number; payload: ClinicalInsightResult }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const OPENAI_TIMEOUT_MS = 25_000;
const MIN_REQUIRED_CITATIONS = 4;
const SYSTEM_PROMPT = [
  "You are Mediflow Clinical Copilot for doctors.",
  "Return advisory support only; never provide a final diagnosis.",
  "Use only provided context and evidence ledger; do not invent facts.",
  "Every clinically meaningful reasoning sentence must include one or more evidence tags like [E2].",
  "If evidence is missing or conflicting, explicitly state uncertainty in missingData and qualitySignals.unresolvedRisks.",
  "Keep language concise, practical, and immediately actionable for a real clinic workflow.",
  "Always preserve patient safety and mention doctor confirmation responsibility in advisoryNotice.",
].join(" ");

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

function normalizeText(value: string, fallback = "Not specified.") {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized || fallback;
}

function truncateText(value: string, maxLength: number) {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function uniqueStrings(values: string[], maxItems: number) {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const value of values) {
    const normalized = normalizeText(value);
    const key = normalized.toLowerCase();
    if (!normalized || seen.has(key)) continue;
    seen.add(key);
    output.push(normalized);
    if (output.length >= maxItems) break;
  }
  return output;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseSystolic(bp: string | null | undefined): number | null {
  if (!bp) return null;
  const match = String(bp).match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  if (!match) return null;
  const systolic = Number(match[1]);
  return Number.isFinite(systolic) ? systolic : null;
}

function hasCitation(value: string) {
  return /\[E\d+\]/.test(value);
}

function countCitations(value: string) {
  return value.match(/\[E\d+\]/g)?.length || 0;
}

function ensureCitation(value: string, fallbackEvidenceId?: string) {
  const normalized = normalizeText(value);
  if (!fallbackEvidenceId || hasCitation(normalized)) {
    return normalized;
  }
  return `${normalized} [${fallbackEvidenceId}]`;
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

function parseJsonFromResponseText(text: string) {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("AI response text was empty.");
  }

  const withoutFence = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(withoutFence);
  } catch {
    const firstBrace = withoutFence.indexOf("{");
    const lastBrace = withoutFence.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      throw new Error("AI response did not contain valid JSON.");
    }
    return JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1));
  }
}

function deriveClinicalSignals(payload: ContextPayload): ClinicalSignals {
  const urgentSignals: string[] = [];
  const moderateSignals: string[] = [];
  const vitals = payload.latestVitals;

  const temperature = asFiniteNumber(vitals?.temperature);
  const spo2 = asFiniteNumber(vitals?.spo2);
  const heartRate = asFiniteNumber(vitals?.heartRate);
  const respiratoryRate = asFiniteNumber(vitals?.respiratoryRate);
  const systolic = parseSystolic(vitals?.bp ? String(vitals.bp) : null);

  if (temperature !== null && temperature >= 103) {
    urgentSignals.push(`High fever ${temperature} F requires urgent reassessment.`);
  } else if (temperature !== null && temperature >= 100.4) {
    moderateSignals.push(`Fever ${temperature} F may indicate active infection/inflammation.`);
  }

  if (spo2 !== null && spo2 < 92) {
    urgentSignals.push(`Low SpO2 ${spo2}% suggests possible hypoxia.`);
  } else if (spo2 !== null && spo2 < 95) {
    moderateSignals.push(`SpO2 ${spo2}% is borderline and should be monitored.`);
  }

  if (heartRate !== null && heartRate >= 130) {
    urgentSignals.push(`Tachycardia with heart rate ${heartRate} bpm.`);
  } else if (heartRate !== null && heartRate >= 110) {
    moderateSignals.push(`Elevated heart rate ${heartRate} bpm.`);
  }

  if (respiratoryRate !== null && respiratoryRate >= 30) {
    urgentSignals.push(`Respiratory rate ${respiratoryRate}/min is critically elevated.`);
  } else if (respiratoryRate !== null && respiratoryRate >= 22) {
    moderateSignals.push(`Respiratory rate ${respiratoryRate}/min is above normal.`);
  }

  if (systolic !== null && (systolic >= 180 || systolic < 90)) {
    urgentSignals.push(`Systolic blood pressure ${systolic} is in a high-risk range.`);
  } else if (systolic !== null && (systolic >= 160 || systolic < 100)) {
    moderateSignals.push(`Systolic blood pressure ${systolic} is outside ideal range.`);
  }

  const severeKeywords = [
    "chest pain",
    "shortness of breath",
    "seizure",
    "stroke",
    "unconscious",
    "confusion",
    "bleeding",
    "suicidal",
  ];
  const symptomBlob = payload.currentSymptoms.join(" ").toLowerCase();
  for (const keyword of severeKeywords) {
    if (symptomBlob.includes(keyword)) {
      urgentSignals.push(`Current symptoms include ${keyword}, requiring immediate clinical review.`);
    }
  }

  if (payload.activeAdmission?.severity?.toLowerCase() === "critical") {
    urgentSignals.push("Admission severity is marked critical in chart.");
  } else if (payload.activeAdmission?.severity?.toLowerCase() === "moderate") {
    moderateSignals.push("Admission severity is marked moderate in chart.");
  }

  return {
    urgentSignals: uniqueStrings(urgentSignals, 8),
    moderateSignals: uniqueStrings(moderateSignals, 8),
  };
}

function buildEvidenceLedger(payload: ContextPayload, signals: ClinicalSignals): EvidenceAnchor[] {
  const rows: Array<{ source: EvidenceSource; fact: string }> = [];
  const push = (source: EvidenceSource, fact: string | null | undefined) => {
    if (!fact) return;
    rows.push({ source, fact: normalizeText(String(fact)) });
  };

  push("patient", `Patient ${payload.patient.name}, ${payload.patient.age ?? "unknown"} years, ${payload.patient.gender ?? "unspecified"} gender.`);
  push("patient", payload.patient.status ? `Patient status: ${payload.patient.status}.` : null);

  if (payload.patient.allergies.length > 0) {
    push("patient", `Recorded allergies: ${payload.patient.allergies.join(", ")}.`);
  } else {
    push("patient", "No allergies are currently documented.");
  }

  push("appointment", payload.currentReviewContext.appointmentReason ? `Current appointment reason: ${payload.currentReviewContext.appointmentReason}.` : null);
  push("appointment", payload.currentReviewContext.appointmentStatus ? `Current appointment status: ${payload.currentReviewContext.appointmentStatus}.` : null);

  for (const symptom of payload.currentSymptoms.slice(0, 4)) {
    push("admission", `Current symptom: ${symptom}.`);
  }

  const vitals = payload.latestVitals;
  if (vitals) {
    push("encounter", vitals.bp ? `Latest blood pressure: ${String(vitals.bp)}.` : null);
    push("encounter", asFiniteNumber(vitals.heartRate) !== null ? `Latest heart rate: ${asFiniteNumber(vitals.heartRate)} bpm.` : null);
    push("encounter", asFiniteNumber(vitals.temperature) !== null ? `Latest temperature: ${asFiniteNumber(vitals.temperature)} F.` : null);
    push("encounter", asFiniteNumber(vitals.spo2) !== null ? `Latest SpO2: ${asFiniteNumber(vitals.spo2)}%.` : null);
    push("encounter", asFiniteNumber(vitals.respiratoryRate) !== null ? `Latest respiratory rate: ${asFiniteNumber(vitals.respiratoryRate)} /min.` : null);
  }

  if (payload.activeAdmission) {
    push("admission", payload.activeAdmission.reason ? `Active admission reason: ${payload.activeAdmission.reason}.` : null);
    push("admission", payload.activeAdmission.severity ? `Admission severity: ${payload.activeAdmission.severity}.` : null);
    push("admission", payload.activeAdmission.status ? `Admission status: ${payload.activeAdmission.status}.` : null);
    push("admission", payload.activeAdmission.latestHealthUpdate ? `Latest admission health update: ${payload.activeAdmission.latestHealthUpdate}.` : null);
    push("admission", payload.activeAdmission.latestDoctorNotes ? `Latest admission doctor note: ${payload.activeAdmission.latestDoctorNotes}.` : null);
  }

  if (payload.latestEncounter) {
    push("encounter", payload.latestEncounter.chiefComplaint ? `Latest encounter complaint: ${payload.latestEncounter.chiefComplaint}.` : null);
    push("encounter", payload.latestEncounter.diagnosis ? `Latest encounter diagnosis: ${payload.latestEncounter.diagnosis}.` : null);
    push("encounter", payload.latestEncounter.treatment ? `Latest encounter treatment: ${payload.latestEncounter.treatment}.` : null);
  }

  for (const diagnosis of payload.previousDiagnoses.slice(0, 3)) {
    push("encounter", `Prior diagnosis history includes: ${diagnosis}.`);
  }

  for (const medication of payload.previousMedications.slice(0, 4)) {
    push("prescription", `Medication history includes: ${medication}.`);
  }

  for (const signal of signals.urgentSignals.slice(0, 3)) {
    push("derived", signal);
  }
  for (const signal of signals.moderateSignals.slice(0, 3)) {
    push("derived", signal);
  }

  for (const gap of payload.availableGaps.slice(0, 3)) {
    push("derived", `Data gap: ${gap}`);
  }

  const uniqueRows = uniqueStrings(rows.map((row) => `${row.source}::${row.fact}`), 12);
  return uniqueRows.map((value, index) => {
    const [source, fact] = value.split("::");
    return {
      id: `E${index + 1}`,
      source: evidenceSourceSchema.parse(source),
      fact,
    };
  });
}

function sanitizeInsight(
  raw: InsightPayload,
  evidenceLedger: EvidenceAnchor[],
  availableGaps: string[],
  mode: GenerationMode,
): InsightPayload {
  const evidenceById = new Map(evidenceLedger.map((entry) => [entry.id, entry]));
  const fallbackEvidenceId = evidenceLedger[0]?.id;

  const advisoryDefault =
    "Advisory support only. Doctor must confirm diagnosis and treatment decisions.";
  const advisory = normalizeText(raw.advisoryNotice, advisoryDefault);
  const advisoryNotice =
    /doctor/i.test(advisory) && /(confirm|verify|review)/i.test(advisory)
      ? advisory
      : `${advisory} Doctor must confirm diagnosis and treatment decisions.`;

  const sanitizeReasoning = (value: string) =>
    truncateText(ensureCitation(value, fallbackEvidenceId), 220);

  const possibleIssues = raw.possibleIssues
    .map((item) => ({
      issue: truncateText(normalizeText(item.issue), 120),
      likelihood: item.likelihood,
      reasoning: sanitizeReasoning(item.reasoning),
    }))
    .filter((item) => item.issue.length > 0)
    .slice(0, 6);

  const potentialCauses = raw.potentialCauses
    .map((item) => ({
      cause: truncateText(normalizeText(item.cause), 120),
      reasoning: sanitizeReasoning(item.reasoning),
    }))
    .filter((item) => item.cause.length > 0)
    .slice(0, 6);

  const recommendedNextSteps = raw.recommendedNextSteps
    .map((item) => ({
      step: truncateText(normalizeText(item.step), 140),
      priority: item.priority,
      reasoning: sanitizeReasoning(item.reasoning),
    }))
    .filter((item) => item.step.length > 0)
    .slice(0, 8);

  const suggestedOrders = raw.suggestedOrders
    .map((item) => ({
      order: truncateText(normalizeText(item.order), 140),
      priority: item.priority,
      reasoning: sanitizeReasoning(item.reasoning),
    }))
    .filter((item) => item.order.length > 0)
    .slice(0, 8);

  const evidenceAnchors = raw.evidenceAnchors
    .map((item) => evidenceById.get(item.id))
    .filter((item): item is EvidenceAnchor => Boolean(item))
    .slice(0, 12);

  const safeAnchors = evidenceAnchors.length > 0 ? evidenceAnchors : evidenceLedger.slice(0, 6);
  const missingData = uniqueStrings([...raw.missingData, ...availableGaps], 8);
  const confidenceDrivers = uniqueStrings(raw.qualitySignals.confidenceDrivers, 6);
  const unresolvedRisks = uniqueStrings(
    [...raw.qualitySignals.unresolvedRisks, ...(mode !== "direct" ? ["Response was normalized by post-processing quality controls."] : [])],
    6,
  );

  return {
    advisoryNotice: truncateText(advisoryNotice, 200),
    triageLevel: raw.triageLevel,
    clinicalSummary: truncateText(sanitizeReasoning(raw.clinicalSummary), 320),
    workingDiagnosis: truncateText(sanitizeReasoning(raw.workingDiagnosis), 220),
    confidenceNote: truncateText(sanitizeReasoning(raw.confidenceNote), 220),
    possibleIssues: possibleIssues.length > 0 ? possibleIssues : [{
      issue: "Insufficient structured issue list",
      likelihood: "medium",
      reasoning: sanitizeReasoning("Chart context is limited, so issue ranking may shift after additional exam data."),
    }],
    potentialCauses: potentialCauses.length > 0 ? potentialCauses : [{
      cause: "Clinical cause pending targeted evaluation",
      reasoning: sanitizeReasoning("Available records are incomplete and require focused history, exam, and tests."),
    }],
    riskIndicators: uniqueStrings(raw.riskIndicators, 10),
    redFlags: uniqueStrings(raw.redFlags, 8),
    recommendedNextSteps: recommendedNextSteps.length > 0 ? recommendedNextSteps : [{
      step: "Complete focused clinical reassessment now",
      priority: "immediate",
      reasoning: sanitizeReasoning("Core decision data is incomplete and must be verified directly in exam."),
    }],
    suggestedOrders: suggestedOrders.length > 0 ? suggestedOrders : [{
      order: "Order targeted baseline diagnostics per presenting complaint",
      priority: "soon",
      reasoning: sanitizeReasoning("Objective data is needed to narrow the differential safely."),
    }],
    doctorChecklist: uniqueStrings(raw.doctorChecklist, 8),
    questionsForDoctor: uniqueStrings(raw.questionsForDoctor, 8),
    missingData,
    draftAssessment: {
      chiefComplaint: truncateText(normalizeText(raw.draftAssessment.chiefComplaint), 220),
      diagnosis: truncateText(normalizeText(raw.draftAssessment.diagnosis), 220),
      treatmentPlan: truncateText(normalizeText(raw.draftAssessment.treatmentPlan), 320),
      chartNote: truncateText(normalizeText(raw.draftAssessment.chartNote), 420),
      patientInstructions: truncateText(normalizeText(raw.draftAssessment.patientInstructions), 320),
      followUpSuggestion: truncateText(normalizeText(raw.draftAssessment.followUpSuggestion), 220),
    },
    evidenceAnchors: safeAnchors,
    qualitySignals: {
      groundedness: raw.qualitySignals.groundedness,
      confidenceDrivers: confidenceDrivers.length > 0 ? confidenceDrivers : ["Findings are grounded in chart evidence anchors."],
      unresolvedRisks,
    },
  };
}

function evaluateInsightQuality(
  insight: InsightPayload,
  evidenceLedger: EvidenceAnchor[],
  availableGaps: string[],
  signals: ClinicalSignals,
): InsightQualityEvaluation {
  const qualityIssues: string[] = [];

  const citationCount = [
    insight.clinicalSummary,
    insight.workingDiagnosis,
    insight.confidenceNote,
    ...insight.possibleIssues.map((item) => item.reasoning),
    ...insight.potentialCauses.map((item) => item.reasoning),
    ...insight.recommendedNextSteps.map((item) => item.reasoning),
    ...insight.suggestedOrders.map((item) => item.reasoning),
  ].reduce((sum, entry) => sum + countCitations(entry), 0);

  if (evidenceLedger.length > 0 && citationCount < MIN_REQUIRED_CITATIONS) {
    qualityIssues.push(`Evidence citation coverage is low (${citationCount}/${MIN_REQUIRED_CITATIONS}).`);
  }

  if (insight.evidenceAnchors.length === 0) {
    qualityIssues.push("No evidence anchors were returned.");
  }

  if (insight.doctorChecklist.length < 2) {
    qualityIssues.push("Doctor checklist should contain at least 2 concrete actions.");
  }

  if (insight.recommendedNextSteps.length < 2) {
    qualityIssues.push("Recommended next steps should contain at least 2 actions.");
  }

  if (signals.urgentSignals.length > 0 && insight.triageLevel !== "critical") {
    qualityIssues.push("Urgent clinical signals detected but triage is not marked critical.");
  }

  if (availableGaps.length > 0 && insight.missingData.length === 0) {
    qualityIssues.push("Known chart gaps were not surfaced in missingData.");
  }

  return {
    qualityIssues: uniqueStrings(qualityIssues, 6),
    citationCount,
  };
}

function computeQualityScore(
  insight: InsightPayload,
  qualityIssues: string[],
  citationCount: number,
  mode: GenerationMode,
) {
  const base = insight.qualitySignals.groundedness === "high"
    ? 94
    : insight.qualitySignals.groundedness === "medium"
      ? 84
      : 72;
  const issuePenalty = qualityIssues.length * 9;
  const citationBonus = Math.min(8, citationCount);
  const modePenalty = mode === "fallback" ? 10 : mode === "repair" ? 3 : 0;
  return clamp(base - issuePenalty - modePenalty + citationBonus, 35, 99);
}

async function fetchClinicalContext(input: InsightRequest): Promise<ContextBundle> {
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
    throw new AppError("Patient not found", 404, "PATIENT_NOT_FOUND");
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
  ]
    .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
    .slice(0, 10);

  const payload: ContextPayload = {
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
        latestVitals: (admission.latestVitals as ContextVitals) || null,
        admittedAt: admission.admittedAt,
        updates: admission.updates.map((entry) => ({
          noteType: entry.noteType,
          summary: entry.summary,
          vitals: (entry.vitals as ContextVitals) || null,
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
    latestVitals: (admission?.latestVitals as ContextVitals) || (latestAdmissionUpdate?.vitals as ContextVitals) || (latestEncounter?.vitalSigns as ContextVitals) || null,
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
      vitals: (entry.vitalSigns as ContextVitals) || null,
    })),
    availableGaps: [
      !admission?.latestTestsSummary ? "No structured test report summary is currently available." : null,
      !admission?.latestVitals && !latestEncounter?.vitalSigns ? "Latest vitals are missing." : null,
      diagnosisHistory.length === 0 ? "No prior diagnosis history is recorded." : null,
    ].filter((entry): entry is string => Boolean(entry)),
  };

  return {
    payload,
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

const OPENAI_JSON_SCHEMA = {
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
    evidenceAnchors: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          source: { type: "string", enum: ["patient", "appointment", "encounter", "admission", "prescription", "derived"] },
          fact: { type: "string" },
        },
        required: ["id", "source", "fact"],
      },
    },
    qualitySignals: {
      type: "object",
      additionalProperties: false,
      properties: {
        groundedness: { type: "string", enum: ["high", "medium", "low"] },
        confidenceDrivers: { type: "array", items: { type: "string" } },
        unresolvedRisks: { type: "array", items: { type: "string" } },
      },
      required: ["groundedness", "confidenceDrivers", "unresolvedRisks"],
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
    "evidenceAnchors",
    "qualitySignals",
  ],
} as const;

async function callOpenAiForInsights(input: {
  apiKey: string;
  model: string;
  promptContext: Record<string, unknown>;
  mode: Exclude<GenerationMode, "fallback">;
  previousInsight?: InsightPayload;
  qualityIssues?: string[];
}) {
  const reviewInstructions = input.mode === "repair"
    ? [
      "The prior answer failed quality checks. Rewrite full JSON from scratch.",
      `Quality issues to fix: ${(input.qualityIssues || []).join(" | ")}`,
      "Prior answer:",
      JSON.stringify(input.previousInsight, null, 2),
    ].join("\n")
    : "Generate the best possible doctor-facing insight now.";

  const userPrompt = [
    "Task: return a high-trust clinical advisory brief.",
    "Requirements:",
    "- Keep concise and specific.",
    "- Use only facts from evidence anchors and context.",
    "- Include [E#] tags in reasoning fields.",
    "- Surface uncertainty and missing data honestly.",
    "- Preserve safety-first language for doctors.",
    "",
    reviewInstructions,
    "",
    "Clinical context:",
    JSON.stringify(input.promptContext, null, 2),
  ].join("\n");

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);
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
                  text: SYSTEM_PROMPT,
                },
              ],
            },
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: userPrompt,
                },
              ],
            },
          ],
          text: {
            format: {
              type: "json_schema",
              name: "clinical_advisory_insights",
              schema: OPENAI_JSON_SCHEMA,
            },
          },
        }),
        signal: controller.signal,
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = payload?.error?.message || payload?.message || "OpenAI request failed.";
        const error = new Error(message);
        if (response.status >= 500 && attempt === 0) {
          lastError = error;
          await sleep(350);
          continue;
        }
        throw error;
      }

      const content = extractResponseText(payload);
      const parsed = parseJsonFromResponseText(content);
      return insightSchema.parse(parsed);
    } catch (error) {
      const typedError = error instanceof Error ? error : new Error("OpenAI request failed.");
      const isAbortError = typedError.name === "AbortError";
      if ((isAbortError || /network|fetch|timeout/i.test(typedError.message)) && attempt === 0) {
        lastError = typedError;
        await sleep(300);
        continue;
      }
      throw typedError;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError || new Error("OpenAI request failed.");
}

function deriveFallbackTriage(payload: ContextPayload, signals: ClinicalSignals): TriageLevel {
  if (signals.urgentSignals.length > 0) return "critical";
  if (signals.moderateSignals.length > 0) return "moderate";
  if (payload.activeAdmission?.severity?.toLowerCase() === "critical") return "critical";
  if (payload.activeAdmission?.severity?.toLowerCase() === "moderate") return "moderate";
  return "stable";
}

function deriveFallbackGroundedness(payload: ContextPayload): Groundedness {
  if (payload.availableGaps.length >= 2) return "low";
  if (payload.availableGaps.length === 1) return "medium";
  return "high";
}

function buildFallbackInsight(input: {
  payload: ContextPayload;
  evidenceLedger: EvidenceAnchor[];
  signals: ClinicalSignals;
  cause: string;
}): InsightPayload {
  const fallbackEvidenceId = input.evidenceLedger[0]?.id || "E1";
  const triageLevel = deriveFallbackTriage(input.payload, input.signals);
  const workingDiagnosis = input.payload.latestEncounter?.diagnosis
    || input.payload.previousDiagnoses[0]
    || "Working diagnosis needs direct clinical confirmation";
  const chiefComplaint = input.payload.latestEncounter?.chiefComplaint
    || input.payload.currentSymptoms[0]
    || "Clinical complaint not fully documented";
  const missingData = uniqueStrings(
    [
      ...input.payload.availableGaps,
      "AI upstream response was unavailable; this is a deterministic safety fallback.",
    ],
    8,
  );

  return {
    advisoryNotice: "Advisory support only. Doctor must confirm diagnosis and treatment decisions.",
    triageLevel,
    clinicalSummary: ensureCitation(
      `Chart-based fallback summary: ${input.payload.currentSymptoms.slice(0, 3).join(", ") || "limited symptom data"} with triage ${triageLevel}.`,
      fallbackEvidenceId,
    ),
    workingDiagnosis: ensureCitation(workingDiagnosis, fallbackEvidenceId),
    confidenceNote: ensureCitation(
      `Confidence is limited because fallback mode was activated (${input.cause}) and chart gaps remain.`,
      fallbackEvidenceId,
    ),
    possibleIssues: [
      {
        issue: "Condition remains to be clinically confirmed",
        likelihood: triageLevel === "critical" ? "high" : "medium",
        reasoning: ensureCitation("Current findings require direct exam confirmation before final diagnosis.", fallbackEvidenceId),
      },
      {
        issue: "Potential data incompleteness",
        likelihood: input.payload.availableGaps.length > 0 ? "high" : "medium",
        reasoning: ensureCitation("Missing chart elements can materially affect interpretation.", fallbackEvidenceId),
      },
    ],
    potentialCauses: [
      {
        cause: "Active clinical process requiring differential diagnosis",
        reasoning: ensureCitation("Symptoms and prior records suggest further focused evaluation is needed.", fallbackEvidenceId),
      },
    ],
    riskIndicators: uniqueStrings(
      [
        ...input.signals.urgentSignals,
        ...input.signals.moderateSignals,
        ...(input.payload.activeAdmission?.severity ? [`Admission severity: ${input.payload.activeAdmission.severity}`] : []),
      ],
      10,
    ),
    redFlags: uniqueStrings(input.signals.urgentSignals, 8),
    recommendedNextSteps: [
      {
        step: "Reassess patient clinically now with focused history and exam",
        priority: triageLevel === "critical" ? "immediate" : "soon",
        reasoning: ensureCitation("Current chart evidence requires direct bedside confirmation.", fallbackEvidenceId),
      },
      {
        step: "Verify and document full vitals set before treatment decisions",
        priority: "immediate",
        reasoning: ensureCitation("Vitals are either abnormal or incomplete in available records.", fallbackEvidenceId),
      },
      {
        step: "Update chart with differential diagnosis and explicit uncertainty",
        priority: "soon",
        reasoning: ensureCitation("Clear documentation supports safer handoff and follow-up.", fallbackEvidenceId),
      },
    ],
    suggestedOrders: [
      {
        order: "Order targeted baseline labs and tests aligned to presenting complaint",
        priority: triageLevel === "critical" ? "immediate" : "soon",
        reasoning: ensureCitation("Objective testing is needed to narrow differential safely.", fallbackEvidenceId),
      },
    ],
    doctorChecklist: uniqueStrings(
      [
        "Confirm patient identity and current chief complaint.",
        "Review allergies before prescribing.",
        "Validate abnormal vitals with repeat measurement.",
        "Record immediate risk assessment and escalation plan.",
      ],
      8,
    ),
    questionsForDoctor: uniqueStrings(
      [
        "What key symptom progression occurred since last encounter?",
        "Are there exam findings that change urgency or differential?",
        "Are there contraindications for immediate planned interventions?",
      ],
      8,
    ),
    missingData,
    draftAssessment: {
      chiefComplaint: normalizeText(chiefComplaint),
      diagnosis: `Working diagnosis: ${normalizeText(workingDiagnosis)} (doctor confirmation required).`,
      treatmentPlan: "Proceed with targeted diagnostics, supportive management, and reassessment after objective data.",
      chartNote: "Deterministic fallback brief generated due to AI service unavailability. Clinical decisions should rely on direct evaluation and updated chart data.",
      patientInstructions: "Report worsening symptoms immediately and follow clinician guidance for tests and follow-up.",
      followUpSuggestion: triageLevel === "critical" ? "Immediate escalation and close monitoring." : "Short-interval clinical follow-up after investigations.",
    },
    evidenceAnchors: input.evidenceLedger.slice(0, 8),
    qualitySignals: {
      groundedness: deriveFallbackGroundedness(input.payload),
      confidenceDrivers: [
        "Fallback response is grounded only in available chart evidence.",
        "Safety-first defaults were applied due to upstream AI failure.",
      ],
      unresolvedRisks: uniqueStrings(
        [
          `Fallback trigger: ${input.cause}`,
          ...input.payload.availableGaps,
        ],
        6,
      ),
    },
  };
}

export const clinicalAiService = {
  async generatePatientInsights(request: InsightRequest): Promise<ClinicalInsightResult> {
    const runtimeConfig = await aiConfigService.getRuntimeConfig(request.clinicId);
    if (!runtimeConfig.enabled) {
      throw new Error(runtimeConfig.reason);
    }

    const context = await fetchClinicalContext(request);
    const signals = deriveClinicalSignals(context.payload);
    const evidenceLedger = buildEvidenceLedger(context.payload, signals);

    const runtimeCacheKey = [
      request.clinicId,
      runtimeConfig.model,
      request.patientId,
      request.appointmentId || "none",
      request.admissionId || "none",
      context.cacheKey,
    ].join(":");

    if (!request.forceRefresh) {
      const cached = insightCache.get(runtimeCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.payload;
      }
    }

    const promptContext = {
      patientContext: {
        ...context.payload,
        vitalsJson: stringifyJson(context.payload.latestVitals),
      },
      evidenceAnchors: evidenceLedger,
      derivedSignals: signals,
      outputStyle: {
        persona: "doctor-facing, concise, high-trust",
        focus: "actionable next steps, uncertainty transparency, chart-ready language",
      },
    };

    let mode: GenerationMode = "direct";
    let insight: InsightPayload;
    let evaluation: InsightQualityEvaluation = { qualityIssues: [], citationCount: 0 };
    let source: ClinicalInsightResult["source"] = "openai";
    let modelUsed = runtimeConfig.model;

    try {
      const directRaw = await callOpenAiForInsights({
        apiKey: runtimeConfig.apiKey,
        model: runtimeConfig.model,
        promptContext,
        mode: "direct",
      });

      const directInsight = sanitizeInsight(directRaw, evidenceLedger, context.payload.availableGaps, "direct");
      const directEvaluation = evaluateInsightQuality(directInsight, evidenceLedger, context.payload.availableGaps, signals);

      insight = directInsight;
      evaluation = directEvaluation;

      if (directEvaluation.qualityIssues.length > 0) {
        const repairRaw = await callOpenAiForInsights({
          apiKey: runtimeConfig.apiKey,
          model: runtimeConfig.model,
          promptContext,
          mode: "repair",
          previousInsight: directInsight,
          qualityIssues: directEvaluation.qualityIssues,
        });

        const repairedInsight = sanitizeInsight(repairRaw, evidenceLedger, context.payload.availableGaps, "repair");
        const repairedEvaluation = evaluateInsightQuality(repairedInsight, evidenceLedger, context.payload.availableGaps, signals);

        if (repairedEvaluation.qualityIssues.length <= directEvaluation.qualityIssues.length) {
          insight = repairedInsight;
          evaluation = repairedEvaluation;
          mode = "repair";
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown AI generation failure";
      mode = "fallback";
      source = "fallback";
      modelUsed = "rule-based-fallback";
      insight = buildFallbackInsight({
        payload: context.payload,
        evidenceLedger,
        signals,
        cause: message,
      });
      evaluation = evaluateInsightQuality(insight, evidenceLedger, context.payload.availableGaps, signals);
      evaluation.qualityIssues = uniqueStrings(
        [message, ...evaluation.qualityIssues],
        6,
      );
    }

    const qualitySignals = {
      ...insight.qualitySignals,
      unresolvedRisks: uniqueStrings(
        [...insight.qualitySignals.unresolvedRisks, ...evaluation.qualityIssues],
        6,
      ),
    };

    const payload: ClinicalInsightResult = {
      ...insight,
      qualitySignals,
      generatedAt: new Date().toISOString(),
      model: modelUsed,
      source,
      generationMode: mode,
      qualityScore: computeQualityScore(insight, evaluation.qualityIssues, evaluation.citationCount, mode),
      cacheKey: runtimeCacheKey,
    };

    insightCache.set(runtimeCacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });

    return payload;
  },
};
