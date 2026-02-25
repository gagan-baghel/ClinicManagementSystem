"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Clock, User, AlertCircle, Loader2, RefreshCw } from "lucide-react"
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

function getStatusLabel(status: QueuePatient["status"]) {
  switch (status) {
    case "Arrived":
      return "In Queue"
    case "InQueue":
      return "In Queue"
    case "InProgress":
      return "In Progress"
    case "OnHold":
      return "On Hold"
    case "NoShow":
      return "No Show"
    default:
      return status
  }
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
  }, [didAutoAlignDateRef, doctorId, selectedDate, userRole])

  const updateStatus = async (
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
    await fetchQueue()
    return true
  }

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
      .filter((q) => q.status === "InProgress" || q.status === "InQueue" || q.status === "OnHold" || q.status === "Scheduled" || q.status === "Arrived")
      .sort((a, b) => {
        const weight = (status: QueuePatient["status"]) =>
          status === "InProgress" ? 0 : status === "InQueue" || status === "Arrived" || status === "OnHold" ? 1 : 2
        const wA = weight(a.status)
        const wB = weight(b.status)
        if (wA !== wB) return wA - wB
        return a.checkInTime.getTime() - b.checkInTime.getTime()
      })
    return weighted[0] || null
  }, [selectedDoctorQueue, userRole])
  const waitingCount = selectedDoctorQueue.filter((item) => item.status === "Arrived" || item.status === "InQueue" || item.status === "OnHold").length
  const displayedQueue = [...selectedDoctorQueue].sort((a, b) => a.checkInTime.getTime() - b.checkInTime.getTime())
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
    await fetchQueue()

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
    await fetchQueue()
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
    await fetchQueue()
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
          <h1 className="text-3xl font-bold tracking-tight">Patient Queue</h1>
          <p className="text-muted-foreground">
            {waitingCount} {waitingCount === 1 ? "patient" : "patients"} waiting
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
                className="rounded-xl whitespace-nowrap"
              >
                {doctor.name}
              </Button>
            ))}
          </div>
        </div>
      )}

      {userRole === "doctor" && currentDoctorPatient && (
        <Card className="border-primary/30">
          <CardHeader>
            <CardTitle>Current Patient</CardTitle>
            <CardDescription>
              {currentDoctorPatient.patientName} • {getStatusLabel(currentDoctorPatient.status)}
              {currentDoctorPatient.time ? ` • ${currentDoctorPatient.time}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-sm mb-3">
              <span className="font-medium">Reason:</span> {currentDoctorPatient.reason || "Consultation"}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => router.push(`/patients/${currentDoctorPatient.patientId}`)}>
                View Patient
              </Button>
              {(currentDoctorPatient.status === "Scheduled" || currentDoctorPatient.status === "InQueue" || currentDoctorPatient.status === "Arrived" || currentDoctorPatient.status === "OnHold") && (
                <Button
                  onClick={() => handleStartConsultation(currentDoctorPatient)}
                  disabled={updatingId === currentDoctorPatient.appointmentId}
                >
                  {updatingId === currentDoctorPatient.appointmentId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {updatingId === currentDoctorPatient.appointmentId ? "Updating..." : "Start Consultation"}
                </Button>
              )}
              {currentDoctorPatient.status === "InProgress" && (
                <>
                  <Button variant="outline" onClick={() => openConsultationDialog(currentDoctorPatient)}>
                    Open Diagnosis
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
                    {updatingId === currentDoctorPatient.appointmentId ? "Completing..." : "Complete Diagnosis"}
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
                      {patient.reason}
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
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => { window.location.href = `/patients/${patient.patientId}` }} variant="outline">
                    View Patient
                  </Button>

                  {userRole !== "doctor" && (patient.status === "Scheduled" || patient.status === "Arrived") && (
                    <Button
                      onClick={() => updateStatus(patient.appointmentId, "InQueue", patient.status)}
                      disabled={updatingId === patient.appointmentId}
                    >
                      {updatingId === patient.appointmentId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                      {updatingId === patient.appointmentId ? "Updating..." : "Add to Queue"}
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
                      {updatingId === patient.appointmentId ? "Updating..." : "Start Consultation"}
                    </Button>
                  )}

                  {userRole === "doctor" && patient.status === "InProgress" && (
                    <>
                      <Badge variant="default">Consulting</Badge>
                      <Button variant="outline" onClick={() => openConsultationDialog(patient)}>
                        Open Diagnosis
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
                        {updatingId === patient.appointmentId ? "Completing..." : "Complete Diagnosis"}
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
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Consultation Notes</DialogTitle>
            <DialogDescription>
              {consultationTarget ? `${consultationTarget.patientName} • Save findings before moving forward` : ""}
            </DialogDescription>
          </DialogHeader>

          {consultationLoading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading consultation details...
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Chief Complaint</Label>
                <Textarea
                  value={consultChiefComplaint}
                  onChange={(e) => setConsultChiefComplaint(e.target.value)}
                  placeholder="Describe patient's main complaint"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Examination</Label>
                  <Textarea
                    value={consultExamination}
                    onChange={(e) => setConsultExamination(e.target.value)}
                    placeholder="Vitals/examination notes"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Treatment</Label>
                  <Textarea
                    value={consultTreatment}
                    onChange={(e) => setConsultTreatment(e.target.value)}
                    placeholder="Treatment plan"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Diagnosis / Findings *</Label>
                <Textarea
                  value={consultDiagnosis}
                  onChange={(e) => setConsultDiagnosis(e.target.value)}
                  placeholder="Write findings and diagnosis"
                />
              </div>
              <div className="space-y-2">
                <Label>Notes</Label>
                <Textarea
                  value={consultNotes}
                  onChange={(e) => setConsultNotes(e.target.value)}
                  placeholder="Additional notes"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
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
