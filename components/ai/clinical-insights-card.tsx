"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { AlertTriangle, Brain, ClipboardCheck, Loader2, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api-client";

export type ClinicalInsightDraft = {
  chiefComplaint: string;
  diagnosis: string;
  treatmentPlan: string;
  chartNote: string;
  patientInstructions: string;
  followUpSuggestion: string;
};

type InsightResponse = {
  advisoryNotice: string;
  triageLevel: "critical" | "moderate" | "stable";
  clinicalSummary: string;
  workingDiagnosis: string;
  confidenceNote: string;
  possibleIssues: Array<{
    issue: string;
    likelihood: "high" | "medium" | "low";
    reasoning: string;
  }>;
  potentialCauses: Array<{
    cause: string;
    reasoning: string;
  }>;
  riskIndicators: string[];
  redFlags: string[];
  recommendedNextSteps: Array<{
    step: string;
    priority: "immediate" | "soon" | "routine";
    reasoning: string;
  }>;
  suggestedOrders: Array<{
    order: string;
    priority: "immediate" | "soon" | "routine";
    reasoning: string;
  }>;
  doctorChecklist: string[];
  questionsForDoctor: string[];
  missingData: string[];
  draftAssessment: ClinicalInsightDraft;
  evidenceAnchors?: Array<{
    id: string;
    source: "patient" | "appointment" | "encounter" | "admission" | "prescription" | "derived";
    fact: string;
  }>;
  qualitySignals?: {
    groundedness: "high" | "medium" | "low";
    confidenceDrivers: string[];
    unresolvedRisks: string[];
  };
  generationMode?: "direct" | "repair" | "fallback";
  qualityScore?: number;
  generatedAt: string;
  model: string;
};

type InsightUnavailableResponse = {
  unavailable: true;
  message: string;
};

interface ClinicalInsightsCardProps {
  patientId: string;
  appointmentId?: string;
  admissionId?: string;
  title?: string;
  description?: string;
  mode?: "full" | "compact";
  autoLoad?: boolean;
  onApplyDraft?: (draft: ClinicalInsightDraft) => void;
}

function toneForLikelihood(value: "high" | "medium" | "low"): "destructive" | "secondary" | "outline" {
  if (value === "high") return "destructive";
  if (value === "medium") return "secondary";
  return "outline";
}

function toneForPriority(value: "immediate" | "soon" | "routine"): "destructive" | "secondary" | "outline" {
  if (value === "immediate") return "destructive";
  if (value === "soon") return "secondary";
  return "outline";
}

function toneForTriage(value: "critical" | "moderate" | "stable"): "destructive" | "secondary" | "outline" {
  if (value === "critical") return "destructive";
  if (value === "moderate") return "secondary";
  return "outline";
}

export function ClinicalInsightsCard({
  patientId,
  appointmentId,
  admissionId,
  title = "AI Clinical Assistant",
  description = "Generate AI clinical suggestions on demand from available chart data.",
  mode = "full",
  autoLoad = false,
  onApplyDraft,
}: ClinicalInsightsCardProps) {
  const [isPending, startTransition] = useTransition();
  const [loading, setLoading] = useState(Boolean(autoLoad));
  const [hasRequested, setHasRequested] = useState(Boolean(autoLoad));
  const [data, setData] = useState<InsightResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const aiNeedsSetup =
    !!error &&
    (error.toLowerCase().includes("not configured") ||
      error.toLowerCase().includes("disabled") ||
      error.toLowerCase().includes("api key"));

  const load = useCallback((forceRefresh = false) => {
    setHasRequested(true);
    startTransition(async () => {
      setLoading(true);
      setError(null);
      const response = await api.ai.getPatientInsights({
        patientId,
        appointmentId,
        admissionId,
        forceRefresh,
      });
      setLoading(false);

      if (response.error || !response.data) {
        setData(null);
        setError(response.error || "Unable to load AI insights.");
        return;
      }

      const payload = response.data as InsightResponse | InsightUnavailableResponse;
      if ("unavailable" in payload && payload.unavailable) {
        setData(null);
        setError(payload.message);
        return;
      }

      setError(null);
      setData(payload as InsightResponse);
    });
  }, [admissionId, appointmentId, patientId, startTransition]);

  useEffect(() => {
    setData(null);
    setError(null);
    setLoading(false);
    setHasRequested(Boolean(autoLoad));

    if (autoLoad) {
      load(false);
    }
  }, [autoLoad, load]);

  const hasManualPrompt = !loading && !data && !error && !hasRequested;
  const actionLabel = hasRequested || data || error ? "Refresh AI" : "Generate AI";
  const shouldForceRefresh = hasRequested || Boolean(data) || Boolean(error);

  return (
    <Card className="border-border/70 bg-background text-foreground shadow-sm">
      <CardHeader className="pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-foreground">
              <Brain className="h-5 w-5 text-primary" />
              {title}
            </CardTitle>
            {description ? <CardDescription>{description}</CardDescription> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {data && onApplyDraft ? (
              <Button size="sm" onClick={() => onApplyDraft(data.draftAssessment)} disabled={loading || isPending}>
                <Sparkles className="mr-2 h-4 w-4" />
                Apply AI Draft
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => load(shouldForceRefresh)} disabled={loading || isPending}>
              {(loading || isPending) ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
              {actionLabel}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert className="border-amber-500/30 bg-amber-500/10 text-foreground">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
          <AlertTitle>Advisory only</AlertTitle>
          <AlertDescription>
            AI suggestions only. Doctor review required.
          </AlertDescription>
        </Alert>

        {hasManualPrompt ? (
          <div className="rounded-lg border border-dashed border-border/70 bg-muted/20 p-4">
            <p className="text-sm font-medium">AI is manual on this screen</p>
            <p className="mt-1 text-sm text-muted-foreground">
              No AI request is sent until you press Generate AI.
            </p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Generating AI insight from patient context...
          </div>
        ) : error ? (
          <Alert
            variant={aiNeedsSetup ? "default" : "destructive"}
            className={aiNeedsSetup ? "border-border/70 bg-muted/40 text-foreground" : undefined}
          >
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>{aiNeedsSetup ? "AI assistant setup required" : "AI insight unavailable"}</AlertTitle>
            <AlertDescription>
              {aiNeedsSetup
                ? "Admin must enable the AI assistant and save a valid API key in Settings before doctor AI briefs can be generated."
                : error}
            </AlertDescription>
          </Alert>
        ) : data ? (
          <>
            <div className="grid gap-3 lg:grid-cols-[0.9fr_1.1fr]">
              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium">Doctor brief</p>
                  <Badge variant={toneForTriage(data.triageLevel)}>{data.triageLevel}</Badge>
                  {data.qualitySignals?.groundedness ? (
                    <Badge variant="outline">Groundedness: {data.qualitySignals.groundedness}</Badge>
                  ) : null}
                </div>
                <p className="mt-3 text-sm font-semibold">{data.workingDiagnosis}</p>
                <p className="mt-2 text-sm text-muted-foreground">{data.clinicalSummary}</p>
                <p className="mt-3 text-xs text-muted-foreground">{data.confidenceNote}</p>
              </div>

              <div className="rounded-lg border border-border/70 bg-background p-4">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                  Immediate doctor checklist
                </div>
                <div className="mt-3 space-y-2">
                  {data.doctorChecklist.length > 0 ? data.doctorChecklist.map((item, index) => (
                    <p key={`${item}-${index}`} className="text-sm text-muted-foreground">• {item}</p>
                  )) : (
                    <p className="text-sm text-muted-foreground">No checklist items were generated.</p>
                  )}
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  {data.advisoryNotice} Generated {new Date(data.generatedAt).toLocaleString()} using {data.model}
                  {typeof data.qualityScore === "number" ? ` • Quality ${Math.round(data.qualityScore)}/100` : ""}
                  {data.generationMode ? ` • Mode: ${data.generationMode}` : ""}.
                </p>
              </div>
            </div>

            {mode === "compact" ? null : (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-lg border bg-background p-4">
                  <p className="mb-2 text-sm font-semibold">Evidence anchors</p>
                  <div className="space-y-2">
                    {data.evidenceAnchors && data.evidenceAnchors.length > 0 ? data.evidenceAnchors.map((entry, index) => (
                      <div key={`${entry.id}-${index}`} className="rounded-lg border border-border/70 bg-background p-3">
                        <p className="text-xs font-medium text-muted-foreground">{entry.id} · {entry.source}</p>
                        <p className="text-sm text-muted-foreground">{entry.fact}</p>
                      </div>
                    )) : (
                      <p className="text-sm text-muted-foreground">No explicit evidence anchors were returned.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border bg-background p-4">
                  <p className="mb-2 text-sm font-semibold">Reliability signals</p>
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Confidence drivers</p>
                      <div className="mt-1 space-y-1">
                        {data.qualitySignals?.confidenceDrivers?.length ? data.qualitySignals.confidenceDrivers.map((item, index) => (
                          <p key={`${item}-${index}`} className="text-sm text-muted-foreground">• {item}</p>
                        )) : (
                          <p className="text-sm text-muted-foreground">No confidence drivers listed.</p>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Unresolved risks</p>
                      <div className="mt-1 space-y-1">
                        {data.qualitySignals?.unresolvedRisks?.length ? data.qualitySignals.unresolvedRisks.map((item, index) => (
                          <p key={`${item}-${index}`} className="text-sm text-muted-foreground">• {item}</p>
                        )) : (
                          <p className="text-sm text-muted-foreground">No unresolved risks listed.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-lg border bg-background p-4">
                <p className="mb-2 text-sm font-semibold">Suggested tests or orders</p>
                <div className="space-y-2">
                  {data.suggestedOrders.length > 0 ? data.suggestedOrders.map((item, index) => (
                    <div key={`${item.order}-${index}`} className="rounded-lg border border-border/70 bg-background p-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{item.order}</span>
                        <Badge variant={toneForPriority(item.priority)}>{item.priority}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{item.reasoning}</p>
                    </div>
                  )) : (
                    <p className="text-sm text-muted-foreground">No specific tests or orders suggested.</p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border bg-background p-4">
                <p className="mb-2 text-sm font-semibold">Draft chart language</p>
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="font-medium">Chief complaint</p>
                    <p className="text-muted-foreground">{data.draftAssessment.chiefComplaint}</p>
                  </div>
                  <div>
                    <p className="font-medium">Diagnosis</p>
                    <p className="text-muted-foreground">{data.draftAssessment.diagnosis}</p>
                  </div>
                  <div>
                    <p className="font-medium">Treatment plan</p>
                    <p className="text-muted-foreground">{data.draftAssessment.treatmentPlan}</p>
                  </div>
                  {mode === "full" ? (
                    <>
                      <div>
                        <p className="font-medium">Chart note</p>
                        <p className="text-muted-foreground">{data.draftAssessment.chartNote}</p>
                      </div>
                      <div>
                        <p className="font-medium">Patient instructions</p>
                        <p className="text-muted-foreground">{data.draftAssessment.patientInstructions}</p>
                      </div>
                      <div>
                        <p className="font-medium">Follow-up suggestion</p>
                        <p className="text-muted-foreground">{data.draftAssessment.followUpSuggestion}</p>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            {mode === "compact" ? null : (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-sm font-semibold">Possible issues</p>
                  <div className="space-y-2">
                    {data.possibleIssues.length > 0 ? data.possibleIssues.map((item, index) => (
                      <div key={`${item.issue}-${index}`} className="rounded-lg border bg-background p-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{item.issue}</span>
                          <Badge variant={toneForLikelihood(item.likelihood)}>{item.likelihood}</Badge>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">{item.reasoning}</p>
                      </div>
                    )) : (
                      <p className="text-sm text-muted-foreground">No specific issue pattern was generated.</p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold">Potential causes</p>
                  <div className="space-y-2">
                    {data.potentialCauses.length > 0 ? data.potentialCauses.map((item, index) => (
                      <div key={`${item.cause}-${index}`} className="rounded-lg border bg-background p-3">
                        <p className="text-sm font-medium">{item.cause}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{item.reasoning}</p>
                      </div>
                    )) : (
                      <p className="text-sm text-muted-foreground">No probable causes listed.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-sm font-semibold">Risk indicators</p>
                  <div className="flex flex-wrap gap-2">
                    {data.riskIndicators.length > 0 ? data.riskIndicators.map((item, index) => (
                      <Badge key={`${item}-${index}`} variant="secondary">{item}</Badge>
                    )) : (
                      <p className="text-sm text-muted-foreground">No major risk indicators flagged from available data.</p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold">Red flags</p>
                  <div className="space-y-2">
                    {data.redFlags.length > 0 ? data.redFlags.map((item, index) => (
                      <div key={`${item}-${index}`} className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200 dark:text-red-100">
                        {item}
                      </div>
                    )) : (
                      <p className="text-sm text-muted-foreground">No explicit red flags listed.</p>
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold">Recommended next steps</p>
                  <div className="space-y-2">
                    {data.recommendedNextSteps.length > 0 ? data.recommendedNextSteps.map((item, index) => (
                      <div key={`${item.step}-${index}`} className="rounded-lg border bg-background p-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{item.step}</span>
                          <Badge variant={toneForPriority(item.priority)}>{item.priority}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{item.reasoning}</p>
                      </div>
                    )) : (
                      <p className="text-sm text-muted-foreground">No next-step recommendations returned.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-lg border bg-background p-4">
                <p className="mb-2 text-sm font-semibold">Questions for the doctor</p>
                <div className="space-y-2">
                  {data.questionsForDoctor.length > 0 ? data.questionsForDoctor.map((item, index) => (
                    <p key={`${item}-${index}`} className="text-sm text-muted-foreground">• {item}</p>
                  )) : (
                    <p className="text-sm text-muted-foreground">No clarifying questions suggested.</p>
                  )}
                </div>
              </div>

              <div className="rounded-lg border bg-background p-4">
                <p className="mb-2 text-sm font-semibold">Missing data or uncertainty</p>
                <div className="space-y-2">
                  {data.missingData.length > 0 ? data.missingData.map((item, index) => (
                    <p key={`${item}-${index}`} className="text-sm text-muted-foreground">• {item}</p>
                  )) : (
                    <p className="text-sm text-muted-foreground">No major missing-data caveats were noted.</p>
                  )}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
