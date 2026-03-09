"use client";

import { useEffect, useMemo, useState } from "react";
import { BedDouble, HeartPulse, Loader2, Plus, RefreshCw, Stethoscope } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { api } from "@/lib/api-client";
import { ClinicalInsightsCard } from "@/components/ai/clinical-insights-card";
import { useToast } from "@/hooks/use-toast";

type WorkspaceUser = {
  id: string;
  name: string;
  role: "admin" | "doctor" | "receptionist";
};

type AdmissionRecord = {
  id: string;
  patientId: string;
  doctorId: string;
  reason: string;
  symptoms: string[];
  status: "Admitted" | "UnderObservation" | "ReadyForDischarge" | "Discharged";
  severity: "Critical" | "Moderate" | "Stable";
  roomNumber?: string | null;
  bedNumber?: string | null;
  monitoringFrequency?: string | null;
  nextCheckupAt?: string | null;
  followUpDate?: string | null;
  scheduledProcedure?: string | null;
  latestHealthUpdate?: string | null;
  latestDoctorNotes?: string | null;
  latestTestsSummary?: string | null;
  latestVitals?: Record<string, unknown> | null;
  updatedAt: string;
  admittedAt: string;
  patient: {
    id: string;
    name: string;
    age: number;
    gender: string;
    phone: string;
    bloodGroup?: string | null;
    allergies?: string[];
  };
  doctor: {
    id: string;
    name: string;
  };
  updates: Array<{
    id: string;
    noteType: string;
    summary: string;
    severity?: string | null;
    status?: string | null;
    scheduledProcedure?: string | null;
    nextCheckupAt?: string | null;
    followUpDate?: string | null;
    createdAt: string;
    author?: {
      id: string;
      name: string;
      role: string;
    } | null;
  }>;
};

type DoctorOption = { id: string; name: string };
type PatientOption = { id: string; name: string; age: number; gender: string; phone: string };

const severityOrder: Record<string, number> = {
  Critical: 0,
  Moderate: 1,
  Stable: 2,
};

function toInputDateTimeLocal(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function splitSymptoms(raw: string) {
  return raw
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function severityBadgeVariant(value: string): "destructive" | "secondary" | "outline" {
  if (value === "Critical") return "destructive";
  if (value === "Moderate") return "secondary";
  return "outline";
}

interface AdmissionsWorkspaceProps {
  user: WorkspaceUser;
}

export function AdmissionsWorkspace({ user }: AdmissionsWorkspaceProps) {
  const { toast } = useToast();
  const isDoctor = user.role === "doctor";
  const canCreateAdmission = user.role !== "doctor";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);
  const [selectedAdmissionId, setSelectedAdmissionId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");

  const [doctorOptions, setDoctorOptions] = useState<DoctorOption[]>([]);
  const [patientOptions, setPatientOptions] = useState<PatientOption[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);

  const [createForm, setCreateForm] = useState({
    patientId: "",
    doctorId: "",
    reason: "",
    symptoms: "",
    severity: "Stable",
    roomNumber: "",
    bedNumber: "",
    monitoringFrequency: "",
    nextCheckupAt: "",
    followUpDate: "",
    scheduledProcedure: "",
    carePlan: "",
    latestHealthUpdate: "",
  });

  const [updateForm, setUpdateForm] = useState({
    status: "Admitted",
    severity: "Stable",
    latestHealthUpdate: "",
    latestDoctorNotes: "",
    latestTestsSummary: "",
    scheduledProcedure: "",
    nextCheckupAt: "",
    followUpDate: "",
  });

  const [monitoringForm, setMonitoringForm] = useState({
    noteType: "MONITORING",
    summary: "",
    status: "",
    severity: "",
    scheduledProcedure: "",
    nextCheckupAt: "",
    followUpDate: "",
    bp: "",
    heartRate: "",
    temperature: "",
    spo2: "",
  });

  const loadReferenceData = async () => {
    const [doctorsRes, patientsRes] = await Promise.all([
      api.doctors.getAll(),
      api.patients.getAll({ limit: 200 }),
    ]);

    if (!doctorsRes.error && Array.isArray(doctorsRes.data)) {
      const doctors = doctorsRes.data.map((entry: any) => ({ id: entry.id, name: entry.name }));
      setDoctorOptions(doctors);
      setCreateForm((prev) => ({ ...prev, doctorId: prev.doctorId || doctors[0]?.id || "" }));
    }

    if (!patientsRes.error && Array.isArray(patientsRes.data)) {
      setPatientOptions(
        patientsRes.data.map((entry: any) => ({
          id: entry.id,
          name: entry.name,
          age: entry.age,
          gender: entry.gender,
          phone: entry.phone,
        })),
      );
    }
  };

  const loadAdmissions = async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    const response = await api.admissions.getAll({
      search: search || undefined,
      status: statusFilter,
      severity: severityFilter,
    });

    if (response.error || !Array.isArray(response.data)) {
      toast({
        title: "Failed to load admissions",
        description: response.error || "Please try again.",
        variant: "destructive",
      });
      setAdmissions([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const sorted = [...response.data as AdmissionRecord[]].sort((a, b) => {
      const severityGap = (severityOrder[a.severity] ?? 99) - (severityOrder[b.severity] ?? 99);
      if (severityGap !== 0) return severityGap;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    setAdmissions(sorted);
    setSelectedAdmissionId((current) => current && sorted.some((entry) => entry.id === current) ? current : sorted[0]?.id || null);
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    loadReferenceData();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAdmissions();
    }, 200);
    return () => clearTimeout(timer);
  }, [search, statusFilter, severityFilter]);

  const selectedAdmission = useMemo(
    () => admissions.find((entry) => entry.id === selectedAdmissionId) || null,
    [admissions, selectedAdmissionId],
  );
  const selectedCreatePatient = useMemo(
    () => patientOptions.find((entry) => entry.id === createForm.patientId) || null,
    [createForm.patientId, patientOptions],
  );
  const selectedCreateDoctor = useMemo(
    () => doctorOptions.find((entry) => entry.id === createForm.doctorId) || null,
    [createForm.doctorId, doctorOptions],
  );

  const admissionCounts = useMemo(() => ({
    total: admissions.filter((entry) => entry.status !== "Discharged").length,
    critical: admissions.filter((entry) => entry.status !== "Discharged" && entry.severity === "Critical").length,
    moderate: admissions.filter((entry) => entry.status !== "Discharged" && entry.severity === "Moderate").length,
    stable: admissions.filter((entry) => entry.status !== "Discharged" && entry.severity === "Stable").length,
  }), [admissions]);

  const createAdmission = async () => {
    if (!createForm.patientId || !createForm.doctorId || !createForm.reason.trim()) {
      toast({
        title: "Missing admission details",
        description: "Patient, doctor, and reason are required.",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);
    const response = await api.admissions.create({
      patientId: createForm.patientId,
      doctorId: createForm.doctorId,
      reason: createForm.reason.trim(),
      symptoms: splitSymptoms(createForm.symptoms),
      severity: createForm.severity,
      roomNumber: createForm.roomNumber || undefined,
      bedNumber: createForm.bedNumber || undefined,
      monitoringFrequency: createForm.monitoringFrequency || undefined,
      nextCheckupAt: createForm.nextCheckupAt || undefined,
      followUpDate: createForm.followUpDate || undefined,
      scheduledProcedure: createForm.scheduledProcedure || undefined,
      carePlan: createForm.carePlan || undefined,
      latestHealthUpdate: createForm.latestHealthUpdate || undefined,
    });
    setSaving(false);

    if (response.error) {
      toast({
        title: "Admission failed",
        description: response.error,
        variant: "destructive",
      });
      return;
    }

    setCreateOpen(false);
    setCreateForm({
      patientId: "",
      doctorId: doctorOptions[0]?.id || "",
      reason: "",
      symptoms: "",
      severity: "Stable",
      roomNumber: "",
      bedNumber: "",
      monitoringFrequency: "",
      nextCheckupAt: "",
      followUpDate: "",
      scheduledProcedure: "",
      carePlan: "",
      latestHealthUpdate: "",
    });
    toast({
      title: "Patient admitted",
      description: "Admission record has been created and linked to the existing patient profile.",
    });
    loadAdmissions(true);
  };

  const openUpdateDialog = (admission: AdmissionRecord) => {
    setSelectedAdmissionId(admission.id);
    setUpdateForm({
      status: admission.status,
      severity: admission.severity,
      latestHealthUpdate: admission.latestHealthUpdate || "",
      latestDoctorNotes: admission.latestDoctorNotes || "",
      latestTestsSummary: admission.latestTestsSummary || "",
      scheduledProcedure: admission.scheduledProcedure || "",
      nextCheckupAt: toInputDateTimeLocal(admission.nextCheckupAt),
      followUpDate: toInputDateTimeLocal(admission.followUpDate),
    });
    setUpdateOpen(true);
  };

  const updateAdmission = async () => {
    if (!selectedAdmission) return;

    setSaving(true);
    const response = await api.admissions.update(selectedAdmission.id, {
      status: updateForm.status,
      severity: updateForm.severity,
      latestHealthUpdate: updateForm.latestHealthUpdate || undefined,
      latestDoctorNotes: updateForm.latestDoctorNotes || undefined,
      latestTestsSummary: updateForm.latestTestsSummary || undefined,
      scheduledProcedure: updateForm.scheduledProcedure || undefined,
      nextCheckupAt: updateForm.nextCheckupAt || undefined,
      followUpDate: updateForm.followUpDate || undefined,
    });
    setSaving(false);

    if (response.error) {
      toast({
        title: "Update failed",
        description: response.error,
        variant: "destructive",
      });
      return;
    }

    setUpdateOpen(false);
    toast({
      title: "Admission updated",
      description: "Latest status and planning details have been saved.",
    });
    loadAdmissions(true);
  };

  const addMonitoringUpdate = async () => {
    if (!selectedAdmission || !monitoringForm.summary.trim()) {
      toast({
        title: "Monitoring update required",
        description: "Add a summary before saving the monitoring update.",
        variant: "destructive",
      });
      return;
    }

    const vitals: Record<string, number | string> = {};
    if (monitoringForm.bp) vitals.bp = monitoringForm.bp;
    if (monitoringForm.heartRate) vitals.heartRate = Number(monitoringForm.heartRate);
    if (monitoringForm.temperature) vitals.temperature = Number(monitoringForm.temperature);
    if (monitoringForm.spo2) vitals.spo2 = Number(monitoringForm.spo2);

    setSavingUpdate(true);
    const response = await api.admissions.addUpdate(selectedAdmission.id, {
      noteType: monitoringForm.noteType,
      summary: monitoringForm.summary.trim(),
      status: monitoringForm.status || undefined,
      severity: monitoringForm.severity || undefined,
      scheduledProcedure: monitoringForm.scheduledProcedure || undefined,
      nextCheckupAt: monitoringForm.nextCheckupAt || undefined,
      followUpDate: monitoringForm.followUpDate || undefined,
      vitals: Object.keys(vitals).length > 0 ? vitals : undefined,
    });
    setSavingUpdate(false);

    if (response.error) {
      toast({
        title: "Failed to save update",
        description: response.error,
        variant: "destructive",
      });
      return;
    }

    setMonitoringForm({
      noteType: "MONITORING",
      summary: "",
      status: "",
      severity: "",
      scheduledProcedure: "",
      nextCheckupAt: "",
      followUpDate: "",
      bp: "",
      heartRate: "",
      temperature: "",
      spo2: "",
    });
    toast({
      title: "Monitoring update saved",
      description: "The latest health update is now part of the admission timeline.",
    });
    loadAdmissions(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            {isDoctor ? "Admitted Patients Dashboard" : "Patient Admission Management"}
          </h2>
          <p className="text-muted-foreground">
            {isDoctor
              ? "Track admitted patients by severity, review latest updates, and use AI suggestions as an advisory layer."
              : "Admit patients, assign doctors, schedule monitoring, and manage follow-up workflows without changing existing patient records."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => loadAdmissions(true)} disabled={refreshing}>
            {refreshing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
          {canCreateAdmission ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Admit Patient
            </Button>
          ) : null}
        </div>
      </div>

      <Alert>
        <HeartPulse className="h-4 w-4" />
        <AlertTitle>Backward-compatible admission layer</AlertTitle>
        <AlertDescription>
          Admission records are stored separately and linked to existing patients, so current patient workflows remain intact.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Admissions</CardDescription>
            <CardTitle>{admissionCounts.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Critical</CardDescription>
            <CardTitle>{admissionCounts.critical}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Moderate</CardDescription>
            <CardTitle>{admissionCounts.moderate}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Stable</CardDescription>
            <CardTitle>{admissionCounts.stable}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Admission Queue</CardTitle>
              <CardDescription>Prioritized by severity and most recent update.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3">
                <Input
                  placeholder="Search patient, reason, room..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All status</SelectItem>
                      <SelectItem value="Admitted">Admitted</SelectItem>
                      <SelectItem value="UnderObservation">Observation</SelectItem>
                      <SelectItem value="ReadyForDischarge">Ready for discharge</SelectItem>
                      <SelectItem value="Discharged">Discharged</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={severityFilter} onValueChange={setSeverityFilter}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All severity</SelectItem>
                      <SelectItem value="Critical">Critical</SelectItem>
                      <SelectItem value="Moderate">Moderate</SelectItem>
                      <SelectItem value="Stable">Stable</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-10 text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading admissions...
                </div>
              ) : admissions.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No admissions found for the selected filters.
                </div>
              ) : (
                <div className="space-y-3">
                  {admissions.map((admission) => (
                    <button
                      type="button"
                      key={admission.id}
                      onClick={() => setSelectedAdmissionId(admission.id)}
                      className={`w-full rounded-xl border p-4 text-left transition ${
                        selectedAdmissionId === admission.id ? "border-blue-400 bg-blue-50/60" : "bg-background hover:border-blue-200"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{admission.patient.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {admission.reason}
                          </p>
                        </div>
                        <Badge variant={severityBadgeVariant(admission.severity)}>{admission.severity}</Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Badge variant="outline">{admission.status}</Badge>
                        <Badge variant="outline">Dr. {admission.doctor.name}</Badge>
                        {admission.roomNumber ? <Badge variant="outline">Room {admission.roomNumber}</Badge> : null}
                      </div>
                      <p className="mt-3 text-sm text-muted-foreground">
                        {admission.latestHealthUpdate || "No recent health update recorded."}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {selectedAdmission ? (
            <>
              <Card>
                <CardHeader>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <BedDouble className="h-5 w-5 text-blue-700" />
                        {selectedAdmission.patient.name}
                      </CardTitle>
                      <CardDescription>
                        {selectedAdmission.patient.age} years • {selectedAdmission.patient.gender} • Dr. {selectedAdmission.doctor.name}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant={severityBadgeVariant(selectedAdmission.severity)}>{selectedAdmission.severity}</Badge>
                      <Badge variant="outline">{selectedAdmission.status}</Badge>
                      {!isDoctor ? (
                        <Button size="sm" variant="outline" onClick={() => openUpdateDialog(selectedAdmission)}>
                          Update Admission
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reason</p>
                      <p className="mt-1 text-sm">{selectedAdmission.reason}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Symptoms</p>
                      <p className="mt-1 text-sm">{selectedAdmission.symptoms.join(", ") || "Not recorded"}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Monitoring</p>
                      <p className="mt-1 text-sm">{selectedAdmission.monitoringFrequency || "Not scheduled"}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Next Checkup</p>
                      <p className="mt-1 text-sm">
                        {selectedAdmission.nextCheckupAt ? new Date(selectedAdmission.nextCheckupAt).toLocaleString() : "Not scheduled"}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-2">
                    <div className="rounded-lg border p-4">
                      <p className="text-sm font-semibold">Latest health update</p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {selectedAdmission.latestHealthUpdate || "No recent health update recorded."}
                      </p>
                      <div className="mt-3 grid gap-2 text-sm">
                        <p><span className="font-medium">Scheduled procedure:</span> {selectedAdmission.scheduledProcedure || "None"}</p>
                        <p><span className="font-medium">Follow-up:</span> {selectedAdmission.followUpDate ? new Date(selectedAdmission.followUpDate).toLocaleString() : "Not scheduled"}</p>
                        <p><span className="font-medium">Doctor notes:</span> {selectedAdmission.latestDoctorNotes || "Not recorded"}</p>
                        <p><span className="font-medium">Test summary:</span> {selectedAdmission.latestTestsSummary || "Not recorded"}</p>
                      </div>
                    </div>

                    <div className="rounded-lg border p-4">
                      <p className="text-sm font-semibold">Patient summary</p>
                      <div className="mt-2 grid gap-2 text-sm">
                        <p><span className="font-medium">Phone:</span> {selectedAdmission.patient.phone}</p>
                        <p><span className="font-medium">Blood group:</span> {selectedAdmission.patient.bloodGroup || "Not recorded"}</p>
                        <p><span className="font-medium">Allergies:</span> {(selectedAdmission.patient.allergies || []).join(", ") || "None recorded"}</p>
                        <p><span className="font-medium">Admitted at:</span> {new Date(selectedAdmission.admittedAt).toLocaleString()}</p>
                        <p><span className="font-medium">Latest update:</span> {new Date(selectedAdmission.updatedAt).toLocaleString()}</p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Stethoscope className="h-5 w-5 text-blue-700" />
                    Monitoring and Timeline
                  </CardTitle>
                  <CardDescription>Daily observation notes, follow-up planning, and recent procedural updates.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 xl:grid-cols-[1.2fr_minmax(0,1fr)]">
                    <div className="space-y-3">
                      {selectedAdmission.updates.length > 0 ? selectedAdmission.updates.map((entry) => (
                        <div key={entry.id} className="rounded-lg border p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline">{entry.noteType}</Badge>
                            {entry.status ? <Badge variant="outline">{entry.status}</Badge> : null}
                            {entry.severity ? <Badge variant={severityBadgeVariant(entry.severity)}>{entry.severity}</Badge> : null}
                            <span className="text-xs text-muted-foreground">
                              {new Date(entry.createdAt).toLocaleString()}
                              {entry.author?.name ? ` • ${entry.author.name}` : ""}
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-muted-foreground">{entry.summary}</p>
                        </div>
                      )) : (
                        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                          No monitoring updates recorded yet.
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border p-4">
                      <p className="text-sm font-semibold">Add monitoring update</p>
                      <div className="mt-3 space-y-3">
                        <Select value={monitoringForm.noteType} onValueChange={(value) => setMonitoringForm((prev) => ({ ...prev, noteType: value }))}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="MONITORING">Monitoring</SelectItem>
                            <SelectItem value="STATUS">Status</SelectItem>
                            <SelectItem value="TEST">Test</SelectItem>
                            <SelectItem value="PROCEDURE">Procedure</SelectItem>
                            <SelectItem value="FOLLOW_UP">Follow-up</SelectItem>
                          </SelectContent>
                        </Select>
                        <Textarea
                          placeholder="Latest observations, nursing notes, or follow-up plan..."
                          value={monitoringForm.summary}
                          onChange={(event) => setMonitoringForm((prev) => ({ ...prev, summary: event.target.value }))}
                          rows={4}
                        />
                        <div className="grid grid-cols-2 gap-3">
                          <Input placeholder="BP" value={monitoringForm.bp} onChange={(event) => setMonitoringForm((prev) => ({ ...prev, bp: event.target.value }))} />
                          <Input placeholder="Heart rate" value={monitoringForm.heartRate} onChange={(event) => setMonitoringForm((prev) => ({ ...prev, heartRate: event.target.value }))} />
                          <Input placeholder="Temperature" value={monitoringForm.temperature} onChange={(event) => setMonitoringForm((prev) => ({ ...prev, temperature: event.target.value }))} />
                          <Input placeholder="SpO2" value={monitoringForm.spo2} onChange={(event) => setMonitoringForm((prev) => ({ ...prev, spo2: event.target.value }))} />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <Select value={monitoringForm.status || "none"} onValueChange={(value) => setMonitoringForm((prev) => ({ ...prev, status: value === "none" ? "" : value }))}>
                            <SelectTrigger>
                              <SelectValue placeholder="Status" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No status change</SelectItem>
                              <SelectItem value="Admitted">Admitted</SelectItem>
                              <SelectItem value="UnderObservation">Observation</SelectItem>
                              <SelectItem value="ReadyForDischarge">Ready for discharge</SelectItem>
                              <SelectItem value="Discharged">Discharged</SelectItem>
                            </SelectContent>
                          </Select>
                          <Select value={monitoringForm.severity || "none"} onValueChange={(value) => setMonitoringForm((prev) => ({ ...prev, severity: value === "none" ? "" : value }))}>
                            <SelectTrigger>
                              <SelectValue placeholder="Severity" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No severity change</SelectItem>
                              <SelectItem value="Critical">Critical</SelectItem>
                              <SelectItem value="Moderate">Moderate</SelectItem>
                              <SelectItem value="Stable">Stable</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <Input
                          placeholder="Scheduled procedure"
                          value={monitoringForm.scheduledProcedure}
                          onChange={(event) => setMonitoringForm((prev) => ({ ...prev, scheduledProcedure: event.target.value }))}
                        />
                        <div className="grid grid-cols-1 gap-3">
                          <Input type="datetime-local" value={monitoringForm.nextCheckupAt} onChange={(event) => setMonitoringForm((prev) => ({ ...prev, nextCheckupAt: event.target.value }))} />
                          <Input type="datetime-local" value={monitoringForm.followUpDate} onChange={(event) => setMonitoringForm((prev) => ({ ...prev, followUpDate: event.target.value }))} />
                        </div>
                        <Button onClick={addMonitoringUpdate} disabled={savingUpdate} className="w-full">
                          {savingUpdate ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                          Save Monitoring Update
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {(isDoctor || user.role === "admin") ? (
                <ClinicalInsightsCard
                  patientId={selectedAdmission.patientId}
                  admissionId={selectedAdmission.id}
                  title="AI Admission Insight"
                  description="AI review of the admitted patient using latest admission updates, history, prescriptions, and available notes."
                />
              ) : null}
            </>
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-muted-foreground">
                Select an admission to review its details.
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[88vh] max-w-6xl overflow-hidden p-0">
          <DialogHeader className="border-b border-border/70 px-6 py-5">
            <DialogTitle>Admit Patient</DialogTitle>
            <DialogDescription>Create an admission record linked to the existing patient profile.</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[calc(88vh-154px)] gap-0 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="overflow-y-auto px-6 py-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Patient</Label>
                  <Select value={createForm.patientId} onValueChange={(value) => setCreateForm((prev) => ({ ...prev, patientId: value }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select patient" />
                    </SelectTrigger>
                    <SelectContent>
                      {patientOptions.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>
                          {entry.name} • {entry.age}Y • {entry.phone}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Assigned doctor</Label>
                  <Select value={createForm.doctorId} onValueChange={(value) => setCreateForm((prev) => ({ ...prev, doctorId: value }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select doctor" />
                    </SelectTrigger>
                    <SelectContent>
                      {doctorOptions.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>
                          {entry.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Reason for admission</Label>
                  <Textarea value={createForm.reason} onChange={(event) => setCreateForm((prev) => ({ ...prev, reason: event.target.value }))} rows={4} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Symptoms</Label>
                  <Textarea
                    value={createForm.symptoms}
                    onChange={(event) => setCreateForm((prev) => ({ ...prev, symptoms: event.target.value }))}
                    placeholder="Comma or line-separated symptoms"
                    rows={4}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Severity</Label>
                  <Select value={createForm.severity} onValueChange={(value) => setCreateForm((prev) => ({ ...prev, severity: value }))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Critical">Critical</SelectItem>
                      <SelectItem value="Moderate">Moderate</SelectItem>
                      <SelectItem value="Stable">Stable</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Monitoring frequency</Label>
                  <Input value={createForm.monitoringFrequency} onChange={(event) => setCreateForm((prev) => ({ ...prev, monitoringFrequency: event.target.value }))} placeholder="Every 4 hours" />
                </div>
                <div className="space-y-2">
                  <Label>Room number</Label>
                  <Input value={createForm.roomNumber} onChange={(event) => setCreateForm((prev) => ({ ...prev, roomNumber: event.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>Bed number</Label>
                  <Input value={createForm.bedNumber} onChange={(event) => setCreateForm((prev) => ({ ...prev, bedNumber: event.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>Next checkup</Label>
                  <Input type="datetime-local" value={createForm.nextCheckupAt} onChange={(event) => setCreateForm((prev) => ({ ...prev, nextCheckupAt: event.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>Follow-up</Label>
                  <Input type="datetime-local" value={createForm.followUpDate} onChange={(event) => setCreateForm((prev) => ({ ...prev, followUpDate: event.target.value }))} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Scheduled procedure</Label>
                  <Input value={createForm.scheduledProcedure} onChange={(event) => setCreateForm((prev) => ({ ...prev, scheduledProcedure: event.target.value }))} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Care plan / latest health update</Label>
                  <Textarea value={createForm.latestHealthUpdate} onChange={(event) => setCreateForm((prev) => ({ ...prev, latestHealthUpdate: event.target.value }))} rows={4} />
                </div>
              </div>
            </div>
            <aside className="overflow-y-auto border-t border-border/70 bg-muted/20 px-6 py-5 lg:border-l lg:border-t-0">
              <div className="space-y-4 lg:sticky lg:top-0">
                <div className="rounded-xl border border-border/70 bg-background/90 p-4">
                  <p className="text-sm font-semibold text-foreground">Admission preview</p>
                  <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                    <div className="flex justify-between gap-3">
                      <span>Patient</span>
                      <span className="text-right font-medium text-foreground">{selectedCreatePatient?.name || "Not selected"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Assigned doctor</span>
                      <span className="text-right font-medium text-foreground">{selectedCreateDoctor?.name || "Not selected"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Severity</span>
                      <span className="text-right font-medium text-foreground">{createForm.severity}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Symptoms entered</span>
                      <span className="text-right font-medium text-foreground">{splitSymptoms(createForm.symptoms).length}</span>
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-border/70 bg-background/90 p-4 text-sm text-muted-foreground">
                  Keep the operational fields complete before saving so the doctor sees room, severity, and monitoring expectations immediately.
                </div>
              </div>
            </aside>
          </div>
          <div className="border-t border-border/70 bg-background/95 px-6 py-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button onClick={createAdmission} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Create Admission
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={updateOpen} onOpenChange={setUpdateOpen}>
        <DialogContent className="max-h-[88vh] max-w-6xl overflow-hidden p-0">
          <DialogHeader className="border-b border-border/70 px-6 py-5">
            <DialogTitle>Update Admission</DialogTitle>
            <DialogDescription>Adjust severity, status, and latest operational notes for the selected patient.</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[calc(88vh-154px)] gap-0 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="overflow-y-auto px-6 py-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select value={updateForm.status} onValueChange={(value) => setUpdateForm((prev) => ({ ...prev, status: value }))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Admitted">Admitted</SelectItem>
                      <SelectItem value="UnderObservation">Under observation</SelectItem>
                      <SelectItem value="ReadyForDischarge">Ready for discharge</SelectItem>
                      <SelectItem value="Discharged">Discharged</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Severity</Label>
                  <Select value={updateForm.severity} onValueChange={(value) => setUpdateForm((prev) => ({ ...prev, severity: value }))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Critical">Critical</SelectItem>
                      <SelectItem value="Moderate">Moderate</SelectItem>
                      <SelectItem value="Stable">Stable</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Latest health update</Label>
                  <Textarea value={updateForm.latestHealthUpdate} onChange={(event) => setUpdateForm((prev) => ({ ...prev, latestHealthUpdate: event.target.value }))} rows={4} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Doctor notes</Label>
                  <Textarea value={updateForm.latestDoctorNotes} onChange={(event) => setUpdateForm((prev) => ({ ...prev, latestDoctorNotes: event.target.value }))} rows={4} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Test summary</Label>
                  <Textarea value={updateForm.latestTestsSummary} onChange={(event) => setUpdateForm((prev) => ({ ...prev, latestTestsSummary: event.target.value }))} rows={4} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Scheduled procedure</Label>
                  <Input value={updateForm.scheduledProcedure} onChange={(event) => setUpdateForm((prev) => ({ ...prev, scheduledProcedure: event.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>Next checkup</Label>
                  <Input type="datetime-local" value={updateForm.nextCheckupAt} onChange={(event) => setUpdateForm((prev) => ({ ...prev, nextCheckupAt: event.target.value }))} />
                </div>
                <div className="space-y-2">
                  <Label>Follow-up</Label>
                  <Input type="datetime-local" value={updateForm.followUpDate} onChange={(event) => setUpdateForm((prev) => ({ ...prev, followUpDate: event.target.value }))} />
                </div>
              </div>
            </div>
            <aside className="overflow-y-auto border-t border-border/70 bg-muted/20 px-6 py-5 lg:border-l lg:border-t-0">
              <div className="space-y-4 lg:sticky lg:top-0">
                <div className="rounded-xl border border-border/70 bg-background/90 p-4">
                  <p className="text-sm font-semibold text-foreground">Selected admission</p>
                  <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                    <div className="flex justify-between gap-3">
                      <span>Patient</span>
                      <span className="text-right font-medium text-foreground">{selectedAdmission?.patient.name || "-"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Doctor</span>
                      <span className="text-right font-medium text-foreground">{selectedAdmission?.doctor.name || "-"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Current status</span>
                      <span className="text-right font-medium text-foreground">{selectedAdmission?.status || "-"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Current severity</span>
                      <span className="text-right font-medium text-foreground">{selectedAdmission?.severity || "-"}</span>
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-border/70 bg-background/90 p-4 text-sm text-muted-foreground">
                  Update the core operational details here so the doctor dashboard and admission board stay synchronized.
                </div>
              </div>
            </aside>
          </div>
          <div className="border-t border-border/70 bg-background/95 px-6 py-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setUpdateOpen(false)}>Cancel</Button>
              <Button onClick={updateAdmission} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Save Admission Changes
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
