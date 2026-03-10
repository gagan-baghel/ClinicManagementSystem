"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ArrowLeft, ClipboardList, Loader2, Pill } from "lucide-react"
import { api } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/AuthContext"
import { formatDateForDisplay, formatDateTimeForDisplay, formatStatusLabel } from "@/lib/utils"
import { ClinicalInsightsCard } from "@/components/ai/clinical-insights-card"

interface PatientDetailsViewProps {
  patientId: string
}

export function PatientDetailsView({ patientId }: PatientDetailsViewProps) {
  const router = useRouter()
  const { toast } = useToast()
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [patient, setPatient] = useState<any>(null)
  const [selectedVisit, setSelectedVisit] = useState<any | null>(null)

  useEffect(() => {
    const loadPatient = async () => {
      setLoading(true)
      const response = await api.patients.getById(patientId)
      setLoading(false)
      if (response.error || !response.data) {
        toast({
          title: "Failed to load patient details",
          description: response.error || "Please try again.",
          variant: "destructive",
        })
        return
      }
      setPatient(response.data)
    }

    loadPatient()
  }, [patientId, toast])

  const encounterHistory = useMemo(() => {
    if (!patient?.encounters || !Array.isArray(patient.encounters)) return []
    return [...patient.encounters].sort(
      (a, b) => new Date(b.encounterDate || b.updatedAt).getTime() - new Date(a.encounterDate || a.updatedAt).getTime(),
    )
  }, [patient])
  const appointmentById = useMemo(() => {
    const map = new Map<string, any>()
    if (Array.isArray(patient?.appointments)) {
      for (const appointment of patient.appointments) {
        if (appointment?.id) {
          map.set(appointment.id, appointment)
        }
      }
    }
    return map
  }, [patient])

  const isDoctor = user?.role === "doctor"

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading patient details...
      </div>
    )
  }

  if (!patient) {
    return <div className="text-muted-foreground">Patient not found.</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{isDoctor ? "Patient Clinical History" : "Patient Details"}</h2>
          <p className="text-muted-foreground">
            {isDoctor ? "Diagnosis and consultation records for this patient." : "Comprehensive profile and visit history"}
          </p>
        </div>
        <Button variant="outline" onClick={() => router.push("/patients")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Patients
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{isDoctor ? "Clinical Snapshot" : patient.name}</CardTitle>
          <CardDescription>
            {patient.gender} • {patient.age} years • {patient.phone}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2 lg:grid-cols-4">
            <div>
              <span className="font-medium">Blood Group:</span> {patient.bloodGroup || "Not specified"}
            </div>
            <div>
              <span className="font-medium">Status:</span>{" "}
              <Badge variant={patient.status === "Active" ? "default" : "secondary"}>{patient.status}</Badge>
            </div>
            <div>
              <span className="font-medium">Last Visit:</span> {patient.lastVisit ? formatDateForDisplay(patient.lastVisit) : "-"}
            </div>
            <div>
              <span className="font-medium">Address:</span> {patient.address || "-"}
            </div>
          </div>

          <div className="mt-4 rounded border p-3 text-sm">
            <div className="font-medium mb-1">{isDoctor ? "History flags" : "Insurance"}</div>
            {isDoctor ? (
              <div className="space-y-1 text-muted-foreground">
                <div>
                  <span className="font-medium text-foreground">Known allergies:</span>{" "}
                  {(patient.allergies || []).length > 0 ? (patient.allergies || []).join(", ") : "None recorded"}
                </div>
                <div>
                  <span className="font-medium text-foreground">Encounter count:</span> {encounterHistory.length}
                </div>
                <div>
                  <span className="font-medium text-foreground">Most recent doctor:</span>{" "}
                  {encounterHistory[0]?.doctor?.name || "-"}
                </div>
              </div>
            ) : patient.insuranceInfo?.provider ? (
              <div className="space-y-1 text-muted-foreground">
                <div><span className="font-medium text-foreground">Provider:</span> {patient.insuranceInfo.provider}</div>
                <div><span className="font-medium text-foreground">Policy Number:</span> {patient.insuranceInfo.policyNumber || "-"}</div>
                <div><span className="font-medium text-foreground">Valid Until:</span> {patient.insuranceInfo.validUntil ? formatDateForDisplay(patient.insuranceInfo.validUntil) : "-"}</div>
              </div>
            ) : (
              <div className="text-muted-foreground">No insurance details on file.</div>
            )}
          </div>

          <div className="mt-4">
            <span className="font-medium text-sm">{isDoctor ? "Allergy / caution list:" : "Allergies:"}</span>
            <div className="flex flex-wrap gap-2 mt-2">
              {(patient.allergies || []).length > 0 ? (
                (patient.allergies || []).map((a: string, i: number) => (
                  <Badge key={`${a}-${i}`} variant="destructive">{a}</Badge>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">No known allergies</span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {isDoctor ? (
        <ClinicalInsightsCard
          patientId={patientId}
          title="AI Consultation Insight"
          description="Generate suggestions from the patient profile, encounter history, prescriptions, and recorded notes only when needed."
        />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Visit Wise Prescription History</CardTitle>
          <CardDescription>Each card is one visit. Open View Details for full A-to-Z information.</CardDescription>
        </CardHeader>
        <CardContent>
          {encounterHistory.length === 0 ? (
            <div className="text-muted-foreground">No previous encounter history.</div>
          ) : (
            <div className="space-y-3">
              {encounterHistory.map((enc: any) => {
                const linkedAppointment = appointmentById.get(enc.appointmentId)
                return (
                  <Card key={enc.id} className="border-border/70">
                    <CardContent className="pt-4">
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div className="space-y-1">
                          <p className="text-base font-semibold">
                            Visit: {formatDateForDisplay(enc.encounterDate || enc.updatedAt)}
                          </p>
                          <p className="text-sm text-muted-foreground">Doctor: {enc.doctor?.name || "-"}</p>
                          <p className="text-sm text-muted-foreground">
                            Prescription: {enc.prescription ? `${enc.prescription.items?.length || 0} medicines` : "Not prescribed"}
                          </p>
                          {linkedAppointment ? (
                            <div className="space-y-1 pt-1 text-xs text-muted-foreground">
                              <p>Booked slot: {formatDateForDisplay(linkedAppointment.date)} • {linkedAppointment.time || "--:--"}</p>
                              {linkedAppointment.startedAt ? <p>Started: {formatDateTimeForDisplay(linkedAppointment.startedAt)}</p> : null}
                              {linkedAppointment.completedAt ? <p>Ended: {formatDateTimeForDisplay(linkedAppointment.completedAt)}</p> : null}
                            </div>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={enc.status === "Completed" ? "default" : "secondary"}>{formatStatusLabel(enc.status || "-")}</Badge>
                          <Button size="sm" onClick={() => setSelectedVisit(enc)}>
                            View Details
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selectedVisit)} onOpenChange={(open) => !open && setSelectedVisit(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              Visit Details - {selectedVisit ? formatDateForDisplay(selectedVisit.encounterDate || selectedVisit.updatedAt) : ""}
            </DialogTitle>
            <DialogDescription>
              {patient?.name} • {selectedVisit?.doctor?.name || "Doctor not assigned"}
            </DialogDescription>
          </DialogHeader>

          {selectedVisit ? (
            <div className="space-y-5">
              {(() => {
                const linkedAppointment = appointmentById.get(selectedVisit.appointmentId)
                if (!linkedAppointment) return null
                return (
                  <div className="rounded-md border p-3">
                    <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                      <ClipboardList className="h-4 w-4" />
                      Visit Timing
                    </div>
                    <div className="grid gap-3 text-sm md:grid-cols-2">
                      <div>
                        <p className="font-medium">Booked Slot</p>
                        <p className="text-muted-foreground">
                          {formatDateForDisplay(linkedAppointment.date)} • {linkedAppointment.time || "--:--"}
                        </p>
                      </div>
                      <div>
                        <p className="font-medium">Queue Status</p>
                        <p className="text-muted-foreground">{formatStatusLabel(linkedAppointment.status || "-")}</p>
                      </div>
                      <div>
                        <p className="font-medium">Arrived</p>
                        <p className="text-muted-foreground">
                          {linkedAppointment.checkInTime ? formatDateTimeForDisplay(linkedAppointment.checkInTime) : "-"}
                        </p>
                      </div>
                      <div>
                        <p className="font-medium">Consultation Started</p>
                        <p className="text-muted-foreground">
                          {linkedAppointment.startedAt ? formatDateTimeForDisplay(linkedAppointment.startedAt) : "-"}
                        </p>
                      </div>
                      <div>
                        <p className="font-medium">Consultation Ended</p>
                        <p className="text-muted-foreground">
                          {linkedAppointment.completedAt ? formatDateTimeForDisplay(linkedAppointment.completedAt) : "-"}
                        </p>
                      </div>
                    </div>
                  </div>
                )
              })()}
              <div className="rounded-md border p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <ClipboardList className="h-4 w-4" />
                  Consultation
                </div>
                <div className="grid gap-3 text-sm md:grid-cols-2">
                  <div>
                    <p className="font-medium">Chief Complaint</p>
                    <p className="text-muted-foreground">{selectedVisit.chiefComplaint || "-"}</p>
                  </div>
                  <div>
                    <p className="font-medium">Diagnosis</p>
                    <p className="text-muted-foreground">{selectedVisit.diagnosis || "-"}</p>
                  </div>
                  <div>
                    <p className="font-medium">Examination</p>
                    <p className="text-muted-foreground">{selectedVisit.examination || "-"}</p>
                  </div>
                  <div>
                    <p className="font-medium">Treatment</p>
                    <p className="text-muted-foreground">{selectedVisit.treatment || "-"}</p>
                  </div>
                  <div>
                    <p className="font-medium">Visit Status</p>
                    <p className="text-muted-foreground">{formatStatusLabel(selectedVisit.status || "-")}</p>
                  </div>
                  <div>
                    <p className="font-medium">Notes</p>
                    <p className="text-muted-foreground">{selectedVisit.notes || "-"}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-md border p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <Pill className="h-4 w-4" />
                  Prescription
                </div>
                {selectedVisit.prescription ? (
                  <div className="space-y-3 text-sm">
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <p className="font-medium">Created On</p>
                        <p className="text-muted-foreground">
                          {selectedVisit.prescription.date ? formatDateForDisplay(selectedVisit.prescription.date) : "-"}
                        </p>
                      </div>
                      <div>
                        <p className="font-medium">Follow Up</p>
                        <p className="text-muted-foreground">
                          {selectedVisit.prescription.followUpDate
                            ? formatDateForDisplay(selectedVisit.prescription.followUpDate)
                            : "-"}
                        </p>
                      </div>
                    </div>
                    <div>
                      <p className="font-medium">Instructions</p>
                      <p className="text-muted-foreground">{selectedVisit.prescription.instructions || "-"}</p>
                    </div>
                    <div>
                      <p className="font-medium">Pharmacy Notes</p>
                      <p className="text-muted-foreground">{selectedVisit.prescription.pharmacyNotes || "-"}</p>
                    </div>
                    <div>
                      <p className="font-medium">Medicines ({selectedVisit.prescription.items?.length || 0})</p>
                      {Array.isArray(selectedVisit.prescription.items) && selectedVisit.prescription.items.length > 0 ? (
                        <div className="mt-2 space-y-2">
                          {selectedVisit.prescription.items.map((item: any, idx: number) => (
                            <div key={item.id || idx} className="rounded-md bg-muted/50 p-2">
                              <p className="font-medium">{item.medicine || "-"}</p>
                              <p className="text-xs text-muted-foreground">
                                Dosage: {item.dosage || "-"} • Frequency: {item.frequency || "-"} • Duration: {item.duration || "-"}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-muted-foreground">No medicines recorded.</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No prescription was created for this visit.</p>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
