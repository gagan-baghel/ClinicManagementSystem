"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ClipboardList, FileText, Loader2, UserRound } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api } from "@/lib/api-client"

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
}

interface HistoryDetailRecord {
  diagnosis?: string
  chiefComplaint?: string
  examination?: string
  treatment?: string
  notes?: string
  encounterDate?: string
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

  useEffect(() => {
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
          .map((apt: any) => ({
            appointmentId: apt.id,
            patientId: apt.patientId,
            patientName: apt.patient?.name || "Unknown",
            reason: apt.reason || "Consultation",
            date: new Date(apt.date),
            time: apt.time || "--:--",
          }))
          .sort((a, b) => b.date.getTime() - a.date.getTime())

        setPatients(completed)
      } catch {
        setPatients([])
      } finally {
        setLoading(false)
      }
    }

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
      toast({
        title: "No prescription created",
        description: "Opening the prescription page for this visit.",
      })
      router.push(`/prescriptions?appointmentId=${entry.appointmentId}&patientId=${entry.patientId}`)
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
            {showDate ? `${entry.date.toLocaleDateString()} • ${entry.time}` : entry.time}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{entry.reason}</p>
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
            variant="outline"
            size="sm"
            onClick={() => openPrescription(entry)}
            disabled={detailLoadingId === entry.appointmentId}
          >
            {detailLoadingId === entry.appointmentId ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <FileText className="mr-1 h-4 w-4" />
            )}
            Prescription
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
        <CardTitle className="text-base">Patient History</CardTitle>
        <CardDescription>Completed consultations for your patients.</CardDescription>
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
              {activeDialog ? `${activeDialog.entry.patientName} • ${activeDialog.entry.date.toLocaleDateString()}` : ""}
            </DialogDescription>
          </DialogHeader>

          {!activeDetails ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading details...
            </div>
          ) : activeDialog?.type === "diagnosis" ? (
            <div className="space-y-3 text-sm">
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
                    Created on {new Date(activeDetails.prescriptionDate).toLocaleDateString()}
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
    </Card>
  )
}
