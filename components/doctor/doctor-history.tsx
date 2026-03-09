"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ClipboardList, FileText, Loader2, RefreshCw, UserRound } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api } from "@/lib/api-client"
import { formatDateForDisplay, formatDateTimeForDisplay, formatReasonLabel } from "@/lib/utils"

interface DoctorHistoryProps {
  doctorId: string
}

interface HistoryPatientEntry {
  appointmentId: string
  patientId: string
  patientName: string
  reason: string
  date: Date
  time: string
  hasPrescription: boolean
}

interface HistoryDetailRecord {
  diagnosis?: string
  chiefComplaint?: string
  examination?: string
  treatment?: string
  notes?: string
  encounterDate?: string
  bookedDate?: string
  bookedTime?: string
  appointmentStatus?: string
  arrivedAt?: string
  startedAt?: string
  completedAt?: string
  prescriptionId?: string
  prescriptionDate?: string
  instructions?: string
  pharmacyNotes?: string
  medicines: Array<{
    id: string
    medicine: string
    dosage: string
    frequency: string
    duration: string
  }>
}

type HistoryDialogState =
  | {
      type: "diagnosis" | "prescription"
      entry: HistoryPatientEntry
    }
  | null

function startOfDay(date: Date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function isSameDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime()
}

export function DoctorHistory({ doctorId }: DoctorHistoryProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [patients, setPatients] = useState<HistoryPatientEntry[]>([])
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null)
  const [detailMap, setDetailMap] = useState<Record<string, HistoryDetailRecord>>({})
  const [activeDialog, setActiveDialog] = useState<HistoryDialogState>(null)
  const [pendingPrescriptionCreate, setPendingPrescriptionCreate] = useState<HistoryPatientEntry | null>(null)

  const loadHistory = async () => {
    setLoading(true)
    try {
      const response = await api.appointments.getAll({
        doctorId,
        limit: 400,
      })

      if (response.error || !response.data) {
        setPatients([])
        return
      }

      const list = Array.isArray(response.data) ? response.data : []
      const completed = list
        .filter((apt: any) => apt.status === "Completed")
        .map((apt: any) => {
          const completedDate = apt.completedAt ? new Date(apt.completedAt) : new Date(apt.date)
          return {
            appointmentId: apt.id,
            patientId: apt.patientId,
            patientName: apt.patient?.name || "Unknown",
            reason: apt.reason || "Consultation",
            date: completedDate,
            time: apt.time || "--:--",
            hasPrescription: Boolean(apt.encounter?.prescription?.id),
          }
        })
        .sort((a, b) => b.date.getTime() - a.date.getTime())

      setPatients(completed)
    } catch {
      setPatients([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadHistory()
  }, [doctorId])

  const now = new Date()
  const todayStart = startOfDay(now)
  const weekStart = new Date(todayStart)
  weekStart.setDate(weekStart.getDate() - 6)
  const lastMonthStart = new Date(todayStart)
  lastMonthStart.setMonth(lastMonthStart.getMonth() - 1)

  const todayPatients = useMemo(
    () => patients.filter((entry) => isSameDay(entry.date, now)),
    [patients, now],
  )
  const weekPatients = useMemo(
    () => patients.filter((entry) => entry.date >= weekStart),
    [patients, weekStart],
  )
  const lastMonthPatients = useMemo(
    () => patients.filter((entry) => entry.date >= lastMonthStart),
    [patients, lastMonthStart],
  )

  const getAppointmentDetail = async (entry: HistoryPatientEntry) => {
    const cached = detailMap[entry.appointmentId]
    if (cached) return cached

    setDetailLoadingId(entry.appointmentId)
    try {
      const response = await api.appointments.getById(entry.appointmentId)
      if (response.error || !response.data) {
        toast({
          title: "Unable to load visit details",
          description: response.error || "Please try again.",
          variant: "destructive",
        })
        return null
      }

      const appointment: any = response.data
      const encounter = appointment?.encounter
      const prescription = encounter?.prescription
      const detail: HistoryDetailRecord = {
        diagnosis: encounter?.diagnosis || "",
        chiefComplaint: encounter?.chiefComplaint || "",
        examination: encounter?.examination || "",
        treatment: encounter?.treatment || "",
        notes: encounter?.notes || "",
        encounterDate: encounter?.encounterDate || appointment?.completedAt || appointment?.date || "",
        bookedDate: appointment?.date || "",
        bookedTime: appointment?.time || "",
        appointmentStatus: appointment?.status || "",
        arrivedAt: appointment?.checkInTime || appointment?.arrivedAt || "",
        startedAt: appointment?.startedAt || "",
        completedAt: appointment?.completedAt || "",
        prescriptionId: prescription?.id || "",
        prescriptionDate: prescription?.date || "",
        instructions: prescription?.instructions || "",
        pharmacyNotes: prescription?.pharmacyNotes || "",
        medicines: Array.isArray(prescription?.items)
          ? prescription.items.map((item: any) => ({
              id: item.id,
              medicine: item.medicine || "Medicine",
              dosage: item.dosage || "-",
              frequency: item.frequency || "-",
              duration: item.duration || "-",
            }))
          : [],
      }

      setDetailMap((prev) => ({ ...prev, [entry.appointmentId]: detail }))
      return detail
    } finally {
      setDetailLoadingId((current) => (current === entry.appointmentId ? null : current))
    }
  }

  const openDiagnosis = async (entry: HistoryPatientEntry) => {
    const detail = await getAppointmentDetail(entry)
    if (!detail) return

    if (!detail.diagnosis) {
      toast({
        title: "No diagnosis recorded",
        description: "Diagnosis was not saved for this visit.",
      })
      return
    }

    setActiveDialog({ type: "diagnosis", entry })
  }

  const openPrescription = async (entry: HistoryPatientEntry) => {
    const detail = await getAppointmentDetail(entry)
    if (!detail) return

    if (!detail.prescriptionId) {
      setPendingPrescriptionCreate(entry)
      return
    }

    setActiveDialog({ type: "prescription", entry })
  }

  const activeDetails = activeDialog ? detailMap[activeDialog.entry.appointmentId] : null

  const renderList = (entries: HistoryPatientEntry[], emptyMessage: string, showDate: boolean) => {
    if (loading) {
      return <p className="text-sm text-muted-foreground">Loading history...</p>
    }
    if (entries.length === 0) {
      return <p className="text-sm text-muted-foreground">{emptyMessage}</p>
    }

    return entries.map((entry) => (
      <div key={entry.appointmentId} className="rounded-md border p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="font-medium">{entry.patientName}</p>
          <span className="text-xs text-muted-foreground">
            {showDate ? `${formatDateForDisplay(entry.date)} • ${entry.time}` : entry.time}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{formatReasonLabel(entry.reason)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openDiagnosis(entry)}
            disabled={detailLoadingId === entry.appointmentId}
          >
            {detailLoadingId === entry.appointmentId ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <ClipboardList className="mr-1 h-4 w-4" />
            )}
            Diagnosis
          </Button>
          <Button
            variant={entry.hasPrescription ? "outline" : "secondary"}
            size="sm"
            onClick={() => openPrescription(entry)}
            disabled={detailLoadingId === entry.appointmentId}
          >
            {detailLoadingId === entry.appointmentId ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <FileText className="mr-1 h-4 w-4" />
            )}
            {entry.hasPrescription ? "Prescription" : "Create Prescription"}
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={`/patients/${entry.patientId}`}>
              <UserRound className="mr-1 h-4 w-4" />
              Patient Profile
            </Link>
          </Button>
        </div>
      </div>
    ))
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Patient History</CardTitle>
            <CardDescription>Completed consultations for your patients.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadHistory} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span className="ml-1">Refresh</span>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="today">
          <TabsList className="h-auto flex-wrap justify-start gap-1">
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="week">This Week</TabsTrigger>
            <TabsTrigger value="last-month">Last Month</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
          <TabsContent value="today" className="mt-3 space-y-2">
            {renderList(todayPatients, "No patient history for today.", false)}
          </TabsContent>
          <TabsContent value="week" className="mt-3 space-y-2">
            {renderList(weekPatients, "No patient history for this week.", true)}
          </TabsContent>
          <TabsContent value="last-month" className="mt-3 space-y-2">
            {renderList(lastMonthPatients, "No patient history in last month.", true)}
          </TabsContent>
          <TabsContent value="all" className="mt-3 space-y-2">
            {renderList(patients, "No patient history available.", true)}
          </TabsContent>
        </Tabs>
      </CardContent>

      <Dialog open={Boolean(activeDialog)} onOpenChange={(open) => !open && setActiveDialog(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {activeDialog?.type === "diagnosis" ? "Diagnosis Summary" : "Prescription Summary"}
            </DialogTitle>
            <DialogDescription>
              {activeDialog ? `${activeDialog.entry.patientName} • ${formatDateForDisplay(activeDialog.entry.date)}` : ""}
            </DialogDescription>
          </DialogHeader>

          {!activeDetails ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading details...
            </div>
          ) : activeDialog?.type === "diagnosis" ? (
            <div className="space-y-3 text-sm">
              {(activeDetails.bookedDate || activeDetails.startedAt || activeDetails.completedAt) ? (
                <div className="rounded-md border p-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="font-medium">Booked Slot</p>
                      <p className="text-muted-foreground">
                        {activeDetails.bookedDate ? formatDateForDisplay(activeDetails.bookedDate) : "-"}
                        {activeDetails.bookedTime ? ` • ${activeDetails.bookedTime}` : ""}
                      </p>
                    </div>
                    <div>
                      <p className="font-medium">Visit Status</p>
                      <p className="text-muted-foreground">{activeDetails.appointmentStatus || "-"}</p>
                    </div>
                    <div>
                      <p className="font-medium">Arrived</p>
                      <p className="text-muted-foreground">{activeDetails.arrivedAt ? formatDateTimeForDisplay(activeDetails.arrivedAt) : "-"}</p>
                    </div>
                    <div>
                      <p className="font-medium">Started</p>
                      <p className="text-muted-foreground">{activeDetails.startedAt ? formatDateTimeForDisplay(activeDetails.startedAt) : "-"}</p>
                    </div>
                    <div>
                      <p className="font-medium">Ended</p>
                      <p className="text-muted-foreground">{activeDetails.completedAt ? formatDateTimeForDisplay(activeDetails.completedAt) : "-"}</p>
                    </div>
                  </div>
                </div>
              ) : null}
              <div>
                <p className="font-medium">Chief Complaint</p>
                <p className="text-muted-foreground">{activeDetails.chiefComplaint || "-"}</p>
              </div>
              <div>
                <p className="font-medium">Diagnosis</p>
                <p className="text-muted-foreground">{activeDetails.diagnosis || "-"}</p>
              </div>
              <div>
                <p className="font-medium">Examination</p>
                <p className="text-muted-foreground">{activeDetails.examination || "-"}</p>
              </div>
              <div>
                <p className="font-medium">Treatment</p>
                <p className="text-muted-foreground">{activeDetails.treatment || "-"}</p>
              </div>
              <div>
                <p className="font-medium">Notes</p>
                <p className="text-muted-foreground">{activeDetails.notes || "-"}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">Medicines ({activeDetails.medicines.length})</p>
                {activeDetails.prescriptionDate ? (
                  <p className="text-xs text-muted-foreground">
                    Created on {formatDateForDisplay(activeDetails.prescriptionDate)}
                  </p>
                ) : null}
              </div>
              {activeDetails.medicines.length > 0 ? (
                <div className="space-y-2 rounded-md border p-3">
                  {activeDetails.medicines.map((medicine) => (
                    <div key={medicine.id} className="rounded-md bg-muted/50 p-2">
                      <p className="font-medium">{medicine.medicine}</p>
                      <p className="text-xs text-muted-foreground">
                        {medicine.dosage} • {medicine.frequency} • {medicine.duration}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">No medicine items recorded.</p>
              )}
              <div>
                <p className="font-medium">Instructions</p>
                <p className="text-muted-foreground">{activeDetails.instructions || "-"}</p>
              </div>
              <div>
                <p className="font-medium">Pharmacy Notes</p>
                <p className="text-muted-foreground">{activeDetails.pharmacyNotes || "-"}</p>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              onClick={() => {
                if (!activeDialog) return
                router.push(`/prescriptions?appointmentId=${activeDialog.entry.appointmentId}&patientId=${activeDialog.entry.patientId}`)
                setActiveDialog(null)
              }}
            >
              Open Prescription Page
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (!activeDialog) return
                router.push(`/patients/${activeDialog.entry.patientId}`)
                setActiveDialog(null)
              }}
            >
              Open Patient Profile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(pendingPrescriptionCreate)}
        onOpenChange={(open) => !open && setPendingPrescriptionCreate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>No prescription exists</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingPrescriptionCreate
                ? `No prescription exists for ${pendingPrescriptionCreate.patientName} on this visit. Do you want to create one now?`
                : "No prescription exists for this visit. Do you want to create one now?"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!pendingPrescriptionCreate) return
                const entry = pendingPrescriptionCreate
                setPendingPrescriptionCreate(null)
                router.push(`/prescriptions?appointmentId=${entry.appointmentId}&patientId=${entry.patientId}`)
              }}
            >
              Create Prescription
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
