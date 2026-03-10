"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Clock, User, AlertCircle, Loader2, RefreshCw, Activity, ClipboardCheck } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatDistanceToNow } from "date-fns"
import { api } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { formatReasonLabel, formatStatusLabel } from "@/lib/utils"
import { ClinicalInsightsCard, type ClinicalInsightDraft } from "@/components/ai/clinical-insights-card"

interface QueuePatient {
  id: string
  doctorId: string
  patientName: string
  patientId: string
  appointmentId: string
  time?: string
  reason: string
  priority: "Normal" | "Urgent"
  checkInTime: Date
  arrivedAt?: Date | null
  startedAt?: Date | null
  completedAt?: Date | null
  status: "Scheduled" | "Arrived" | "InQueue" | "InProgress" | "OnHold" | "NoShow" | "Completed" | "Cancelled"
  doctorName?: string
  hasPrescription?: boolean
}

interface DoctorOption {
  id: string
  name: string
}

interface DoctorQueueProps {
  doctorId: string
  userRole: "admin" | "receptionist" | "doctor"
}

type ConsultationAction = "save" | "prescription" | "no-prescription"

function toLocalDateYYYYMMDD(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function getPrescriptionActionLabel(hasPrescription?: boolean) {
  return hasPrescription ? "Edit Prescription" : "Open Prescription"
}

export function DoctorQueue({ doctorId, userRole }: DoctorQueueProps) {
  const { toast } = useToast()
  const router = useRouter()
  const [queue, setQueue] = useState<QueuePatient[]>([])
  const [loading, setLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState(toLocalDateYYYYMMDD(new Date()))
  const [selectedDoctorId, setSelectedDoctorId] = useState("")
  const [doctors, setDoctors] = useState<DoctorOption[]>([])
  const didAutoAlignDateRef = useRef(false)

  const [consultationOpen, setConsultationOpen] = useState(false)
  const [consultationLoading, setConsultationLoading] = useState(false)
  const [consultationSaving, setConsultationSaving] = useState(false)
  const [consultationTarget, setConsultationTarget] = useState<QueuePatient | null>(null)
  const [consultationEncounterId, setConsultationEncounterId] = useState<string | null>(null)
  const [consultChiefComplaint, setConsultChiefComplaint] = useState("")
  const [consultExamination, setConsultExamination] = useState("")
  const [consultDiagnosis, setConsultDiagnosis] = useState("")
  const [consultTreatment, setConsultTreatment] = useState("")
  const [consultNotes, setConsultNotes] = useState("")
  const [pendingNoPrescriptionPatient, setPendingNoPrescriptionPatient] = useState<QueuePatient | null>(null)

  const doctorNameById = new Map(doctors.map((d) => [d.id, d.name]))

  const fetchQueue = useCallback(async () => {
    try {
      setLoading(true)
      const doctorNames = new Map(doctors.map((d) => [d.id, d.name]))
      const response = await api.appointments.getAll({
        view: userRole === "doctor" ? "queue" : undefined,
        date: selectedDate,
        doctorId: userRole === "doctor" ? doctorId : selectedDoctorId || undefined,
        limit: 80,
      })

      if (response.error || !response.data) {
        setQueue([])
        return
      }

      const list = Array.isArray(response.data) ? response.data : []
      const queueData: QueuePatient[] = list
        .filter((apt: any) => apt.status === "Scheduled" || apt.status === "Arrived" || apt.status === "InQueue" || apt.status === "InProgress" || apt.status === "OnHold")
        .map((apt: any) => ({
          id: apt.id,
          doctorId: apt.doctorId,
          patientName: apt.patient?.name || "Unknown",
          patientId: apt.patientId,
          appointmentId: apt.id,
          time: apt.time || undefined,
          reason: apt.reason || "Consultation",
          priority: apt.priority || "Normal",
          checkInTime: new Date(apt.checkInTime || apt.date),
          arrivedAt: apt.arrivedAt ? new Date(apt.arrivedAt) : null,
          startedAt: apt.startedAt ? new Date(apt.startedAt) : null,
          completedAt: apt.completedAt ? new Date(apt.completedAt) : null,
          status: apt.status,
          doctorName: apt.doctor?.name || doctorNames.get(apt.doctorId) || "Unknown",
          hasPrescription: Boolean(apt.encounter?.prescription?.id),
        }))
      setQueue(queueData)
    } catch (error) {
      console.error("Error fetching queue:", error)
      setQueue([])
    } finally {
      setLoading(false)
    }
  }, [doctorId, doctors, selectedDate, selectedDoctorId, userRole])

  const applyQueueStatusUpdate = useCallback((appointmentId: string, status: QueuePatient["status"]) => {
    const now = new Date()
    setQueue((current) =>
      current.map((item) => {
        if (item.appointmentId !== appointmentId) return item

        if (status === "InProgress") {
          return {
            ...item,
            status,
            startedAt: now,
            checkInTime: item.checkInTime || now,
          }
        }

        if (status === "InQueue") {
          return {
            ...item,
            status,
            checkInTime: item.checkInTime || now,
          }
        }

        return {
          ...item,
          status,
        }
      }),
    )
  }, [])

  const removeQueuePatient = useCallback((appointmentId: string) => {
    setQueue((current) => current.filter((item) => item.appointmentId !== appointmentId))
  }, [])

  useEffect(() => {
    if (userRole === "doctor") return
    const loadDoctors = async () => {
      const response = await api.doctors.getAll()
      if (response.error || !response.data) {
        setDoctors([])
        return
      }
      const list = Array.isArray(response.data) ? response.data : []
      const mapped = list.map((d: any) => ({ id: d.id, name: d.name }))
      setDoctors(mapped)
      if (mapped.length > 0) {
        setSelectedDoctorId((current) => current || mapped[0].id)
      }
    }
    loadDoctors()
  }, [userRole])

  useEffect(() => {
    fetchQueue()
  }, [fetchQueue])

  useEffect(() => {
    if (userRole !== "doctor") return
    if (didAutoAlignDateRef.current) return
    if (loading) return
    if (queue.length > 0) {
      didAutoAlignDateRef.current = true
      return
    }

    const alignDoctorDate = async () => {
      const response = await api.appointments.getAll({
        doctorId,
        limit: 200,
      })
      if (response.error || !response.data || !Array.isArray(response.data)) return

      const availableDates = Array.from(
        new Set(response.data.map((apt: any) => toLocalDateYYYYMMDD(new Date(apt.date)))),
      ).sort()
      if (availableDates.length === 0) return

      if (availableDates.includes(selectedDate)) {
        didAutoAlignDateRef.current = true
        return
      }

      const today = toLocalDateYYYYMMDD(new Date())
      const nextAvailableDate = availableDates.find((date) => date >= today) || availableDates[0]
      if (nextAvailableDate && nextAvailableDate !== selectedDate) {
        setSelectedDate(nextAvailableDate)
      }
      didAutoAlignDateRef.current = true
    }

    void alignDoctorDate()
  }, [didAutoAlignDateRef, doctorId, loading, queue.length, selectedDate, userRole])

  const updateStatus = useCallback(async (
    appointmentId: string,
    status: "InQueue" | "InProgress",
    expectedCurrentStatus: QueuePatient["status"],
  ) => {
    setUpdatingId(appointmentId)
    const response = await api.appointments.updateStatus(appointmentId, status, expectedCurrentStatus)
    setUpdatingId(null)
    if (response.error) {
      toast({
        title: "Status update blocked",
        description: response.error,
        variant: "destructive",
      })
      return false
    }
    applyQueueStatusUpdate(appointmentId, status)
    void fetchQueue()
    return true
  }, [applyQueueStatusUpdate, fetchQueue, toast])

  const getPriorityColor = (priority: string) => {
    return priority === "Urgent" ? "destructive" : "secondary"
  }

  const getWaitTime = (checkInTime: Date) => {
    return formatDistanceToNow(new Date(checkInTime), { addSuffix: false })
  }

  const selectedDoctorQueue =
    userRole === "doctor" || !selectedDoctorId
      ? queue
      : queue.filter((q) => q.doctorId === selectedDoctorId)
  const currentDoctorPatient = useMemo(() => {
    if (userRole !== "doctor") return null
    const weighted = [...selectedDoctorQueue]
      .filter((q) => q.status === "InProgress" || q.status === "InQueue" || q.status === "OnHold" || q.status === "Arrived")
      .sort((a, b) => {
        const weight = (status: QueuePatient["status"]) =>
          status === "InProgress" ? 0 : status === "InQueue" ? 1 : status === "Arrived" ? 2 : 3
        const wA = weight(a.status)
        const wB = weight(b.status)
        if (wA !== wB) return wA - wB
        const timeA = a.checkInTime?.getTime?.() || a.arrivedAt?.getTime?.() || 0
        const timeB = b.checkInTime?.getTime?.() || b.arrivedAt?.getTime?.() || 0
        return timeA - timeB
      })
    return weighted[0] || null
  }, [selectedDoctorQueue, userRole])
  const waitingCount = selectedDoctorQueue.filter((item) => item.status === "Arrived" || item.status === "InQueue" || item.status === "OnHold").length
  const inProgressCount = selectedDoctorQueue.filter((item) => item.status === "InProgress").length
  const urgentCount = selectedDoctorQueue.filter((item) => item.priority === "Urgent").length
  const displayedQueue = [...selectedDoctorQueue]
    .filter((patient) => userRole !== "doctor" || patient.status !== "Scheduled")
    .sort((a, b) => {
      const weight = (status: QueuePatient["status"]) =>
        status === "InProgress" ? 0 : status === "InQueue" ? 1 : status === "Arrived" ? 2 : status === "OnHold" ? 3 : 4
      const weightDelta = weight(a.status) - weight(b.status)
      if (weightDelta !== 0) return weightDelta
      return a.checkInTime.getTime() - b.checkInTime.getTime()
    })
  const queueList =
    userRole === "doctor" && currentDoctorPatient
      ? displayedQueue.filter((patient) => patient.appointmentId !== currentDoctorPatient.appointmentId)
      : displayedQueue

  const openPrescription = (patient: QueuePatient) => {
    router.push(`/prescriptions?patientId=${patient.patientId}&appointmentId=${patient.appointmentId}`)
  }

  const openConsultationDialog = async (patient: QueuePatient) => {
    setConsultationTarget(patient)
    setConsultationEncounterId(null)
    setConsultChiefComplaint(patient.reason || "Consultation")
    setConsultExamination("")
    setConsultDiagnosis("")
    setConsultTreatment("")
    setConsultNotes("")
    setConsultationLoading(true)
    setConsultationOpen(true)

    const appointmentRes = await api.appointments.getById(patient.appointmentId)
    setConsultationLoading(false)

    if (appointmentRes.error || !appointmentRes.data) {
      return
    }

    const appointment = appointmentRes.data as any
    const encounter = appointment?.encounter

    if (!encounter) {
      return
    }

    setConsultationEncounterId(encounter.id || null)
    setConsultChiefComplaint(encounter.chiefComplaint || patient.reason || "Consultation")
    setConsultExamination(encounter.examination || "")
    setConsultDiagnosis(encounter.diagnosis && encounter.diagnosis !== patient.reason ? encounter.diagnosis : "")
    setConsultTreatment(encounter.treatment || "")
    setConsultNotes(encounter.notes || "")
  }

  const handleStartConsultation = async (patient: QueuePatient) => {
    const moved = await updateStatus(patient.appointmentId, "InProgress", patient.status)
    if (!moved) return

    await openConsultationDialog({ ...patient, status: "InProgress" })
  }

  const saveConsultation = async (action: ConsultationAction) => {
    if (!consultationTarget) return

    const trimmedChiefComplaint = consultChiefComplaint.trim() || consultationTarget.reason || "Consultation"
    const trimmedDiagnosis = consultDiagnosis.trim()

    if ((action === "prescription" || action === "no-prescription") && !trimmedDiagnosis) {
      toast({
        title: "Diagnosis required",
        description: "Please enter diagnosis/findings before continuing.",
        variant: "destructive",
      })
      return
    }

    setConsultationSaving(true)

    let encounterId = consultationEncounterId

    if (encounterId) {
      const updateRes = await api.encounters.update(encounterId, {
        chiefComplaint: trimmedChiefComplaint,
        examination: consultExamination || undefined,
        diagnosis: trimmedDiagnosis || undefined,
        treatment: consultTreatment || undefined,
        notes: consultNotes || undefined,
        status: action === "no-prescription" ? "Completed" : "InProgress",
      })

      if (updateRes.error) {
        setConsultationSaving(false)
        toast({
          title: "Unable to save consultation",
          description: updateRes.error,
          variant: "destructive",
        })
        return
      }
    } else {
      const createRes = await api.encounters.create({
        appointmentId: consultationTarget.appointmentId,
        patientId: consultationTarget.patientId,
        chiefComplaint: trimmedChiefComplaint,
        diagnosis: trimmedDiagnosis || trimmedChiefComplaint,
        examination: consultExamination || undefined,
        treatment: consultTreatment || undefined,
        notes: consultNotes || undefined,
      })

      if (createRes.error || !createRes.data) {
        setConsultationSaving(false)
        toast({
          title: "Unable to save consultation",
          description: createRes.error || "Please try again.",
          variant: "destructive",
        })
        return
      }

      encounterId = (createRes.data as any).id
      setConsultationEncounterId(encounterId)

      if (action === "no-prescription" && encounterId) {
        const completeRes = await api.encounters.update(encounterId, {
          chiefComplaint: trimmedChiefComplaint,
          examination: consultExamination || undefined,
          diagnosis: trimmedDiagnosis,
          treatment: consultTreatment || undefined,
          notes: consultNotes || undefined,
          status: "Completed",
        })

        if (completeRes.error) {
          setConsultationSaving(false)
          toast({
            title: "Unable to complete consultation",
            description: completeRes.error,
            variant: "destructive",
          })
          return
        }
      }
    }

    if (action === "no-prescription") {
      const completionRes = await api.appointments.updateStatus(
        consultationTarget.appointmentId,
        "Completed",
        "InProgress",
        true,
      )

      if (completionRes.error) {
        setConsultationSaving(false)
        toast({
          title: "Unable to complete consultation",
          description: completionRes.error,
          variant: "destructive",
        })
        return
      }
    }

    setConsultationSaving(false)
    void fetchQueue()

    if (action === "save") {
      toast({
        title: "Consultation saved",
        description: "Findings were saved for this patient.",
      })
      return
    }

    setConsultationOpen(false)

    if (action === "prescription") {
      router.push(`/prescriptions?patientId=${consultationTarget.patientId}&appointmentId=${consultationTarget.appointmentId}`)
      return
    }

    toast({
      title: "Consultation completed",
      description: "Patient finished without prescription.",
    })
  }

  const applyConsultationDraft = (draft: ClinicalInsightDraft) => {
    setConsultChiefComplaint(draft.chiefComplaint || "")
    setConsultDiagnosis(draft.diagnosis || "")
    setConsultTreatment(draft.treatmentPlan || "")
    setConsultNotes(draft.chartNote || "")
    toast({
      title: "AI draft applied",
      description: "Review the draft findings before saving the consultation.",
    })
  }

  const handleFinishConsultation = async (patient: QueuePatient) => {
    setUpdatingId(patient.appointmentId)
    const response = await api.appointments.updateStatus(patient.appointmentId, "Completed", "InProgress")
    setUpdatingId(null)

    if (response.error) {
      if (response.error.includes("before saving prescription")) {
        setPendingNoPrescriptionPatient(patient)
        return
      }
      toast({
        title: "Cannot finish consultation",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Consultation completed",
      description: "Patient moved out of active queue.",
    })
    removeQueuePatient(patient.appointmentId)
    void fetchQueue()
  }

  const handleCompleteWithoutPrescription = async () => {
    if (!pendingNoPrescriptionPatient) return
    const target = pendingNoPrescriptionPatient
    setPendingNoPrescriptionPatient(null)

    setUpdatingId(target.appointmentId)
    const response = await api.appointments.updateStatus(
      target.appointmentId,
      "Completed",
      "InProgress",
      true,
    )
    setUpdatingId(null)

    if (response.error) {
      toast({
        title: "Cannot finish consultation",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Consultation completed",
      description: "Completed without prescription.",
    })
    removeQueuePatient(target.appointmentId)
    void fetchQueue()
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {userRole === "doctor" ? "Consultation Workspace" : "Queue Management"}
          </h1>
          <p className="text-muted-foreground">
            {userRole === "doctor"
              ? "Open the active patient, review AI guidance, document findings, and complete the visit from one workspace."
              : "Keep waiting patients moving to the correct doctor without losing the real queue order."}
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Date</Label>
            <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
          </div>
          <Button variant="outline" onClick={fetchQueue} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span className="ml-2">Refresh</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-border/70 bg-card/90">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Activity className="h-4 w-4 text-primary" />
              Waiting now
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{waitingCount}</div>
            <p className="text-xs text-muted-foreground">Patients ready or nearly ready for the doctor.</p>
          </CardContent>
        </Card>
        <Card className="border-border/70 bg-card/90">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <ClipboardCheck className="h-4 w-4 text-primary" />
              In progress
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{inProgressCount}</div>
            <p className="text-xs text-muted-foreground">
              {userRole === "doctor" ? "Consultations currently active for you." : "Consultations currently active."}
            </p>
          </CardContent>
        </Card>
        <Card className="border-border/70 bg-card/90">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Urgent watch</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{urgentCount}</div>
            <p className="text-xs text-muted-foreground">Patients flagged urgent in this filtered queue.</p>
          </CardContent>
        </Card>
        <Card className="border-border/70 bg-card/90">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Filtered queue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{selectedDoctorQueue.length}</div>
            <p className="text-xs text-muted-foreground">
              {userRole === "doctor" ? "All visible visits for your workday." : "Visits for the selected doctor and date."}
            </p>
          </CardContent>
        </Card>
      </div>

      {userRole !== "doctor" && (
        <div className="space-y-1">
          <Label className="text-xs">Doctor View</Label>
          <div className="inline-flex max-w-full items-center gap-1 rounded-2xl bg-muted p-1 overflow-x-auto">
            {doctors.map((doctor) => (
              <Button
                key={doctor.id}
                type="button"
                size="sm"
                variant={selectedDoctorId === doctor.id ? "default" : "ghost"}
                onClick={() => setSelectedDoctorId(doctor.id)}
                className={`rounded-xl whitespace-nowrap ${selectedDoctorId === doctor.id ? "shadow-sm" : "opacity-80 hover:opacity-100"}`}
              >
                {doctor.name}
              </Button>
            ))}
          </div>
        </div>
      )}

      {userRole === "doctor" && currentDoctorPatient && (
        <Card className="border-primary/30 bg-primary/5 dark:bg-blue-500/10">
          <CardHeader className="pb-4">
            <CardTitle>Current Patient</CardTitle>
            <CardDescription>
              {currentDoctorPatient.patientName} • {formatStatusLabel(currentDoctorPatient.status)}
              {currentDoctorPatient.time ? ` • ${currentDoctorPatient.time}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-[1.4fr_0.6fr]">
              <div className="rounded-2xl border border-border/70 bg-background/85 p-4">
                <p className="text-sm font-medium uppercase tracking-[0.16em] text-primary/80">What to review now</p>
                <p className="mt-2 text-lg font-semibold text-foreground">
                  {formatReasonLabel(currentDoctorPatient.reason || "Consultation")}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Open consultation first, apply or edit the AI draft, then finalize prescription or complete the visit.
                </p>
              </div>
              <div className="rounded-2xl border border-border/70 bg-background/85 p-4">
                <p className="text-sm font-medium text-foreground">Queue context</p>
                <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                  <div className="flex items-center justify-between">
                    <span>Waiting behind</span>
                    <span className="font-semibold text-foreground">{queueList.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Urgent in queue</span>
                    <span className="font-semibold text-foreground">{urgentCount}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => router.push(`/patients/${currentDoctorPatient.patientId}`)}>
                View full chart
              </Button>
              {(currentDoctorPatient.status === "Scheduled" || currentDoctorPatient.status === "InQueue" || currentDoctorPatient.status === "Arrived" || currentDoctorPatient.status === "OnHold") && (
                <Button
                  onClick={() => handleStartConsultation(currentDoctorPatient)}
                  disabled={updatingId === currentDoctorPatient.appointmentId}
                >
                  {updatingId === currentDoctorPatient.appointmentId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {updatingId === currentDoctorPatient.appointmentId ? "Updating..." : "Start consultation"}
                </Button>
              )}
              {currentDoctorPatient.status === "InProgress" && (
                <>
                  <Button variant="outline" onClick={() => openConsultationDialog(currentDoctorPatient)}>
                    Open consultation notes
                  </Button>
                  <Button onClick={() => openPrescription(currentDoctorPatient)}>
                    {getPrescriptionActionLabel(currentDoctorPatient.hasPrescription)}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => handleFinishConsultation(currentDoctorPatient)}
                    disabled={updatingId === currentDoctorPatient.appointmentId}
                  >
                    {updatingId === currentDoctorPatient.appointmentId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    {updatingId === currentDoctorPatient.appointmentId ? "Completing..." : "Complete visit"}
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {queueList.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-lg font-medium">{userRole === "doctor" ? "No next patients in queue" : "No patients in queue"}</p>
            <p className="text-sm text-muted-foreground">
              {userRole === "doctor"
                ? "You have no waiting patient after current consultation."
                : "No queue entries for selected doctor on selected date"}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => router.push("/appointments")}>
                Open appointments
              </Button>
              <Button variant="outline" onClick={() => router.push("/patients")}>
                Open patients
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {queueList.map((patient, index) => (
            <Card key={patient.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2">
                      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-primary text-primary-foreground text-sm font-bold">
                        {index + 1}
                      </span>
                      {patient.patientName}
                      {userRole === "doctor" && index === 0 && (
                        <Badge variant="secondary">Next</Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="flex items-center gap-2">
                      <User className="h-4 w-4" />
                      {formatReasonLabel(patient.reason)}
                      {userRole !== "doctor" && patient.doctorName ? ` • ${patient.doctorName}` : ""}
                    </CardDescription>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <Badge variant={getPriorityColor(patient.priority)}>{patient.priority}</Badge>
                    <div className="flex items-center gap-1 text-sm text-muted-foreground">
                      <Clock className="h-4 w-4" />
                      Waiting {getWaitTime(patient.checkInTime)}
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {userRole === "doctor" ? (
                  <div className="mb-4 rounded-2xl border border-border/70 bg-muted/30 p-3 text-sm text-muted-foreground">
                    {patient.status === "InProgress"
                      ? "Continue documentation, review AI notes if needed, then complete the visit."
                      : index === 0
                        ? "This is the next patient to review after your current consultation."
                        : "Patient is already in the visible queue and ready for the next available consultation slot."}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => router.push(`/patients/${patient.patientId}`)} variant="outline">
                    View patient
                  </Button>

                  {userRole !== "doctor" && (patient.status === "Scheduled" || patient.status === "Arrived") && (
                    <Button
                      onClick={() => updateStatus(patient.appointmentId, "InQueue", patient.status)}
                      disabled={updatingId === patient.appointmentId}
                    >
                      {updatingId === patient.appointmentId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                      {updatingId === patient.appointmentId ? "Updating..." : "Add to queue"}
                    </Button>
                  )}

                  {userRole !== "doctor" && patient.status === "InQueue" && (
                    <Badge variant="secondary">Waiting for doctor</Badge>
                  )}

                  {userRole === "doctor" && (patient.status === "Scheduled" || patient.status === "InQueue" || patient.status === "Arrived" || patient.status === "OnHold") && (
                    <Button
                      onClick={() => handleStartConsultation(patient)}
                      disabled={updatingId === patient.appointmentId}
                    >
                      {updatingId === patient.appointmentId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                      {updatingId === patient.appointmentId ? "Updating..." : "Start consultation"}
                    </Button>
                  )}

                  {userRole === "doctor" && patient.status === "InProgress" && (
                    <>
                      <Badge variant="default">Consulting</Badge>
                      <Button variant="outline" onClick={() => openConsultationDialog(patient)}>
                        Open consultation
                      </Button>
                      <Button onClick={() => openPrescription(patient)}>
                        Prescription
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => handleFinishConsultation(patient)}
                        disabled={updatingId === patient.appointmentId}
                      >
                        {updatingId === patient.appointmentId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {updatingId === patient.appointmentId ? "Completing..." : "Complete visit"}
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={consultationOpen} onOpenChange={setConsultationOpen}>
        <DialogContent className="left-0 top-0 h-[100dvh] max-h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-none border-0 p-0 shadow-none">
          <DialogHeader className="border-b border-border/70 bg-background px-6 py-5 pr-16">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
              <div className="space-y-1">
                <DialogTitle className="text-2xl">Consultation</DialogTitle>
              </div>
              {consultationTarget ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border/70 bg-muted/30 px-4 py-3">
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Patient</p>
                    <p className="mt-1 text-sm font-semibold text-foreground">{consultationTarget.patientName}</p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-muted/30 px-4 py-3">
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Visit reason</p>
                    <p className="mt-1 text-sm font-semibold text-foreground">{formatReasonLabel(consultationTarget.reason || "Consultation")}</p>
                  </div>
                </div>
              ) : null}
            </div>
          </DialogHeader>

          {consultationLoading ? (
            <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-10 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading consultation details...
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(420px,0.9fr)]">
              <div className="min-h-0 overflow-y-auto bg-background">
                <div className="space-y-6 px-6 py-6">
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Chief Complaint</Label>
                    <Textarea
                      value={consultChiefComplaint}
                      onChange={(e) => setConsultChiefComplaint(e.target.value)}
                      placeholder="Describe the patient's main complaint and the immediate reason for this consultation"
                      className="min-h-[160px] resize-y"
                    />
                  </div>

                  <div className="grid gap-5 xl:grid-cols-2">
                    <div className="space-y-2">
                      <Label className="text-sm font-semibold">Examination</Label>
                      <Textarea
                        value={consultExamination}
                        onChange={(e) => setConsultExamination(e.target.value)}
                        placeholder="Vitals, physical examination findings, and relevant observations"
                        className="min-h-[220px] resize-y"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-semibold">Treatment Plan</Label>
                      <Textarea
                        value={consultTreatment}
                        onChange={(e) => setConsultTreatment(e.target.value)}
                        placeholder="Treatment plan, immediate steps, procedures, or supportive care"
                        className="min-h-[220px] resize-y"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Diagnosis / Findings *</Label>
                    <Textarea
                      value={consultDiagnosis}
                      onChange={(e) => setConsultDiagnosis(e.target.value)}
                      placeholder="Write your findings, diagnosis, impression, or provisional assessment"
                      className="min-h-[220px] resize-y"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Clinical Notes</Label>
                    <Textarea
                      value={consultNotes}
                      onChange={(e) => setConsultNotes(e.target.value)}
                      placeholder="Additional notes, contextual details, patient-specific considerations, and chart comments"
                      className="min-h-[220px] resize-y"
                    />
                  </div>
                </div>
              </div>

              <div className="min-h-0 overflow-y-auto border-t border-border/70 bg-muted/20 lg:border-l lg:border-t-0">
                <div className="space-y-5 px-6 py-6">
                  {consultationTarget ? (
                    <ClinicalInsightsCard
                      patientId={consultationTarget.patientId}
                      appointmentId={consultationTarget.appointmentId}
                      title="AI Consultation Brief"
                      description=""
                      mode="full"
                      onApplyDraft={applyConsultationDraft}
                    />
                  ) : null}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 border-t border-border/70 px-6 py-4 sm:gap-2">
            <Button variant="outline" onClick={() => setConsultationOpen(false)} disabled={consultationSaving}>
              Back to queue
            </Button>
            <Button variant="outline" onClick={() => saveConsultation("save")} disabled={consultationSaving || consultationLoading}>
              {consultationSaving ? "Saving..." : "Save Findings"}
            </Button>
            <Button variant="secondary" onClick={() => saveConsultation("no-prescription")} disabled={consultationSaving || consultationLoading}>
              {consultationSaving ? "Processing..." : "No Prescription"}
            </Button>
            <Button onClick={() => saveConsultation("prescription")} disabled={consultationSaving || consultationLoading}>
              {consultationSaving ? "Processing..." : "Save & Go to Prescription"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(pendingNoPrescriptionPatient)}
        onOpenChange={(open) => !open && setPendingNoPrescriptionPatient(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Complete without prescription?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingNoPrescriptionPatient
                ? `No prescription exists for ${pendingNoPrescriptionPatient.patientName}. You can still complete consultation now.`
                : "No prescription exists for this visit."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction onClick={handleCompleteWithoutPrescription}>
              Complete without Prescription
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
