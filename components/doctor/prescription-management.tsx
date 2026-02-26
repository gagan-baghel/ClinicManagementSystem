"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { useSearchParams } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Plus, Download, Eye, Search, Loader2, Pencil } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { CreatePrescriptionPage } from "./create-prescription-page"
import { api } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { formatDateForDisplay, formatReasonLabel, formatStatusLabel } from "@/lib/utils"

interface Medicine {
  id: string
  name: string
  dosage: string
  frequency: string
  days: number
  instructions?: string
}

interface PrescriptionRow {
  id: string
  patientId: string
  patientName: string
  patientAge: number
  patientContact?: string
  patientBloodGroup?: string
  date: string
  symptoms: string
  diagnosis: string
  medicines: Medicine[]
  advice: string
  followUpDate?: string
  notes?: string
  appointmentId?: string
  appointmentDate?: string
  appointmentTime?: string
  appointmentReason?: string
  appointmentStatus?: string
}

interface QueuePatient {
  id: string
  name: string
  age: number
  gender: string
  contact: string
  bloodGroup: string
  allergies: string[]
  conditions: string[]
  reason: string
  appointmentId?: string
}

interface PrescriptionManagementProps {
  doctorId: string
}

interface PrescriptionFormDraft {
  symptoms?: string
  diagnosis?: string
  medicines?: Medicine[]
  advice?: string
  followUpDate?: string
  notes?: string
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

function extractDays(duration: string): number {
  const match = duration.match(/\d+/)
  return match ? Number.parseInt(match[0], 10) : 0
}

function mapPrescriptionRow(item: any): PrescriptionRow {
  return {
    id: item.id,
    patientId: item.patientId,
    patientName: item.patient?.name || "Unknown",
    patientAge: item.patient?.age || 0,
    patientContact: item.patient?.phone,
    patientBloodGroup: item.patient?.bloodGroup,
    date: item.date,
    symptoms: item.encounter?.chiefComplaint || "",
    diagnosis: item.diagnosis,
    medicines: (item.items || []).map((med: any) => ({
      id: med.id,
      name: med.medicine,
      dosage: med.dosage,
      frequency: med.frequency,
      days: extractDays(med.duration),
    })),
    advice: item.instructions || "",
    followUpDate: item.followUpDate ? String(item.followUpDate).split("T")[0] : undefined,
    notes: item.pharmacyNotes || undefined,
    appointmentId: item.encounter?.appointmentId || item.encounter?.appointment?.id,
    appointmentDate: item.encounter?.appointment?.date || undefined,
    appointmentTime: item.encounter?.appointment?.time || undefined,
    appointmentReason: item.encounter?.appointment?.reason || undefined,
    appointmentStatus: item.encounter?.appointment?.status || undefined,
  }
}

export function PrescriptionManagement({ doctorId }: PrescriptionManagementProps) {
  const { toast } = useToast()
  const router = useRouter()
  const searchParams = useSearchParams()
  const appointmentIdFromQuery = searchParams.get("appointmentId") || undefined
  const [prescriptions, setPrescriptions] = useState<PrescriptionRow[]>([])
  const [isCreating, setIsCreating] = useState(false)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedAppointmentId, setSelectedAppointmentId] = useState(appointmentIdFromQuery || "all")
  const [currentPatient, setCurrentPatient] = useState<QueuePatient | null>(null)
  const [consultationDraft, setConsultationDraft] = useState<{ symptoms?: string; diagnosis?: string; notes?: string } | null>(null)
  const [formDraft, setFormDraft] = useState<PrescriptionFormDraft | null>(null)
  const [editingPrescription, setEditingPrescription] = useState<PrescriptionRow | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const patientIdFromQuery = searchParams.get("patientId") || undefined

  const loadPrescriptions = useCallback(async () => {
    setIsLoading(true)
    const response = await api.prescriptions.getAll({ doctorId })
    if (response.error || !response.data) {
      toast({
        title: "Failed to load prescriptions",
        description: response.error || "Please try again.",
        variant: "destructive",
      })
      setIsLoading(false)
      return
    }

    const prescriptionList = Array.isArray(response.data) ? response.data : []
    const mapped: PrescriptionRow[] = prescriptionList.map(mapPrescriptionRow)

    setPrescriptions(mapped)
    setIsLoading(false)
  }, [doctorId, toast])

  useEffect(() => {
    loadPrescriptions()
  }, [loadPrescriptions])

  useEffect(() => {
    if (appointmentIdFromQuery) {
      setSelectedAppointmentId(appointmentIdFromQuery)
    }
  }, [appointmentIdFromQuery])

  useEffect(() => {
    const loadQueueContext = async () => {
      if (!patientIdFromQuery && !appointmentIdFromQuery) return

      if (appointmentIdFromQuery) {
        const appointmentRes = await api.appointments.getById(appointmentIdFromQuery)
        if (!appointmentRes.error && appointmentRes.data) {
          const appointment = appointmentRes.data as any
          const patient = appointment.patient
          const existingRes = await api.prescriptions.getAll({ doctorId, appointmentId: appointmentIdFromQuery })
          const existingList = !existingRes.error && Array.isArray(existingRes.data) ? existingRes.data : []
          const existingPrescription = existingList.length > 0 ? mapPrescriptionRow(existingList[0]) : null

          if (patient) {
            setCurrentPatient({
              id: patient.id,
              name: patient.name,
              age: patient.age,
              gender: patient.gender,
              contact: patient.phone,
              bloodGroup: patient.bloodGroup || "",
              allergies: patient.allergies || [],
              conditions: [],
              reason: appointment.reason || "",
              appointmentId: appointment.id,
            })
          }

          if (existingPrescription) {
            setEditingPrescription(existingPrescription)
            setFormDraft({
              symptoms: existingPrescription.symptoms,
              diagnosis: existingPrescription.diagnosis,
              medicines: existingPrescription.medicines,
              advice: existingPrescription.advice,
              followUpDate: existingPrescription.followUpDate || "",
              notes: existingPrescription.notes || "",
            })
            setConsultationDraft(null)
            setIsCreating(true)
            return
          }

          setEditingPrescription(null)
          setFormDraft(null)
          const encounter = appointment.encounter
          setConsultationDraft(
            encounter
              ? {
                symptoms: encounter.chiefComplaint || "",
                diagnosis: encounter.diagnosis || "",
                notes: encounter.notes || "",
              }
              : null,
          )
          setIsCreating(true)
          return
        }
      }

      if (!patientIdFromQuery) return
      const patientRes = await api.patients.getById(patientIdFromQuery)
      if (patientRes.error || !patientRes.data) return

      const patient = patientRes.data as any
      setCurrentPatient({
        id: patient.id,
        name: patient.name,
        age: patient.age,
        gender: patient.gender,
        contact: patient.phone,
        bloodGroup: patient.bloodGroup || "",
        allergies: patient.allergies || [],
        conditions: [],
        reason: "",
        appointmentId: appointmentIdFromQuery,
      })
      setEditingPrescription(null)
      setFormDraft(null)
      setConsultationDraft(null)
      setIsCreating(true)
    }

    loadQueueContext()
  }, [patientIdFromQuery, appointmentIdFromQuery, doctorId])

  const filteredPrescriptions = useMemo(
    () =>
      prescriptions.filter(
        (prescription) =>
          (selectedAppointmentId === "all" || prescription.appointmentId === selectedAppointmentId) &&
          (prescription.patientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            prescription.diagnosis.toLowerCase().includes(searchTerm.toLowerCase())),
      ),
    [prescriptions, searchTerm, selectedAppointmentId],
  )

  const appointmentOptions = useMemo(() => {
    const seen = new Set<string>()
    return prescriptions
      .filter((p) => !!p.appointmentId)
      .map((p) => {
        const id = p.appointmentId as string
        if (seen.has(id)) return null
        seen.add(id)
        const dateLabel = p.appointmentDate ? formatDateForDisplay(p.appointmentDate) : "-"
        const timeLabel = p.appointmentTime || "--:--"
        return {
          id,
          label: `${dateLabel} ${timeLabel} • ${p.patientName}`,
        }
      })
      .filter(Boolean) as Array<{ id: string; label: string }>
  }, [prescriptions])

  const handleCreateNew = () => {
    setEditingPrescription(null)
    setFormDraft(null)
    setConsultationDraft(null)
    setCurrentPatient(null)
    setIsCreating(true)
  }

  const startEditingPrescription = (prescription: PrescriptionRow) => {
    setEditingPrescription(prescription)
    setCurrentPatient({
      id: prescription.patientId,
      name: prescription.patientName,
      age: prescription.patientAge,
      gender: "",
      contact: prescription.patientContact || "",
      bloodGroup: prescription.patientBloodGroup || "",
      allergies: [],
      conditions: [],
      reason: prescription.appointmentReason || "",
      appointmentId: prescription.appointmentId,
    })
    setFormDraft({
      symptoms: prescription.symptoms,
      diagnosis: prescription.diagnosis,
      medicines: prescription.medicines,
      advice: prescription.advice,
      followUpDate: prescription.followUpDate || "",
      notes: prescription.notes || "",
    })
    setConsultationDraft(null)
    setIsCreating(true)
  }

  const handleSavePrescription = async (prescriptionData: any) => {
    const followUpValue =
      prescriptionData.followUpDate === ""
        ? null
        : prescriptionData.followUpDate || undefined

    const payload = {
      patientId: prescriptionData.patientId,
      appointmentId: prescriptionData.appointmentId || appointmentIdFromQuery,
      diagnosis: prescriptionData.diagnosis,
      instructions: editingPrescription ? prescriptionData.advice ?? "" : prescriptionData.advice || undefined,
      pharmacyNotes: editingPrescription ? prescriptionData.notes ?? "" : prescriptionData.notes || undefined,
      followUpDate: followUpValue,
      chiefComplaint: prescriptionData.symptoms || undefined,
      items: (prescriptionData.medicines || []).map((med: any) => ({
        medicine: med.name,
        dosage: med.dosage,
        frequency: med.frequency,
        duration: `${med.days || 0} days`,
      })),
    }

    let updatedExistingForAppointment = false
    let response = editingPrescription
      ? await api.prescriptions.update(editingPrescription.id, payload)
      : await api.prescriptions.create(payload)

    // If another tab/user already created one for this appointment, update it instead of failing.
    if (!editingPrescription && response.status === 409 && payload.appointmentId) {
      const existingRes = await api.prescriptions.getAll({ doctorId, appointmentId: payload.appointmentId })
      const existingList = !existingRes.error && Array.isArray(existingRes.data) ? existingRes.data : []
      const existingPrescription = existingList.length > 0 ? mapPrescriptionRow(existingList[0]) : null

      if (existingPrescription) {
        updatedExistingForAppointment = true
        response = await api.prescriptions.update(existingPrescription.id, payload)
      }
    }

    if (response.error) {
      toast({
        title: editingPrescription ? "Failed to update prescription" : "Failed to create prescription",
        description: response.error,
        variant: "destructive",
      })
      throw new Error(response.error)
    }

    toast({
      title: editingPrescription || updatedExistingForAppointment ? "Prescription updated" : "Prescription created",
      description: editingPrescription || updatedExistingForAppointment
        ? `Prescription for ${prescriptionData.patientName} was updated.`
        : `Prescription for ${prescriptionData.patientName} was saved.`,
    })

    if (appointmentIdFromQuery) {
      router.push("/queue")
      return
    }

    setIsCreating(false)
    setCurrentPatient(null)
    setConsultationDraft(null)
    setFormDraft(null)
    setEditingPrescription(null)
    await loadPrescriptions()
  }

  const printPrescription = (prescription: PrescriptionRow) => {
    const medsRows = prescription.medicines
      .map(
        (m) => `<tr>
          <td>${escapeHtml(m.name)}</td>
          <td>${escapeHtml(m.dosage)}</td>
          <td>${escapeHtml(m.frequency)}</td>
          <td>${m.days || "-"}</td>
        </tr>`,
      )
      .join("")

    const html = `
      <html>
        <head>
          <title>Prescription - ${escapeHtml(prescription.patientName)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #111; }
            h1,h2,h3,p { margin: 0 0 8px; }
            .muted { color: #555; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 12px; }
            th { background: #f5f5f5; }
            .section { margin-top: 18px; }
          </style>
        </head>
        <body>
          <h2>MediFlow Clinic</h2>
          <p class="muted">Prescription</p>
          <div class="section">
            <p><strong>Patient:</strong> ${escapeHtml(prescription.patientName)} (${prescription.patientAge} yrs)</p>
            <p><strong>Date:</strong> ${formatDateForDisplay(prescription.date)}</p>
            ${prescription.patientContact ? `<p><strong>Contact:</strong> ${escapeHtml(prescription.patientContact)}</p>` : ""}
          </div>
          <div class="section">
            ${prescription.symptoms ? `<p><strong>Symptoms:</strong> ${escapeHtml(prescription.symptoms)}</p>` : ""}
            <p><strong>Diagnosis:</strong> ${escapeHtml(prescription.diagnosis)}</p>
          </div>
          <div class="section">
            <h3>Medicines</h3>
            <table>
              <thead><tr><th>Name</th><th>Dosage</th><th>Frequency</th><th>Days</th></tr></thead>
              <tbody>${medsRows}</tbody>
            </table>
          </div>
          ${
            prescription.advice
              ? `<div class="section"><p><strong>Advice:</strong> ${escapeHtml(prescription.advice)}</p></div>`
              : ""
          }
          ${
            prescription.followUpDate
              ? `<div class="section"><p><strong>Follow-up:</strong> ${formatDateForDisplay(prescription.followUpDate)}</p></div>`
              : ""
          }
          ${
            prescription.notes
              ? `<div class="section"><p><strong>Notes:</strong> ${escapeHtml(prescription.notes)}</p></div>`
              : ""
          }
        </body>
      </html>
    `

    const popup = window.open("", "_blank", "noopener,noreferrer")
    if (!popup) {
      toast({
        title: "Popup blocked",
        description: "Please allow popups to download/print prescription.",
        variant: "destructive",
      })
      return
    }
    popup.document.open()
    popup.document.write(html)
    popup.document.close()
    popup.focus()
    popup.print()
  }

  const PrescriptionDialog = ({ prescription }: { prescription: PrescriptionRow }) => (
    <DialogContent className="max-w-3xl">
      <DialogHeader>
        <DialogTitle>Prescription Details - {prescription.patientName}</DialogTitle>
        <DialogDescription>
          {formatDateForDisplay(prescription.date)} • {prescription.patientAge} years
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <h4 className="font-semibold mb-2">Patient Information</h4>
            <div className="text-sm space-y-1">
              <div><span className="font-medium">Name:</span> {prescription.patientName}</div>
              <div><span className="font-medium">Age:</span> {prescription.patientAge} years</div>
              {prescription.patientContact && <div><span className="font-medium">Contact:</span> {prescription.patientContact}</div>}
              {prescription.patientBloodGroup && <div><span className="font-medium">Blood Group:</span> {prescription.patientBloodGroup}</div>}
            </div>
          </div>
          <div>
            <h4 className="font-semibold mb-2">Consultation</h4>
            <div className="text-sm space-y-2">
              {prescription.appointmentId && (
                <div>
                  <span className="font-medium">Appointment:</span>{" "}
                  {prescription.appointmentDate ? formatDateForDisplay(prescription.appointmentDate) : "Unknown date"}
                  {prescription.appointmentTime ? ` • ${prescription.appointmentTime}` : ""}
                </div>
              )}
              {prescription.appointmentReason && (
                <div><span className="font-medium">Visit Reason:</span> {formatReasonLabel(prescription.appointmentReason)}</div>
              )}
              {prescription.appointmentStatus && (
                <div><span className="font-medium">Appointment Status:</span> {formatStatusLabel(prescription.appointmentStatus)}</div>
              )}
              {prescription.symptoms && <div><span className="font-medium">Symptoms:</span> {prescription.symptoms}</div>}
              <div><span className="font-medium">Diagnosis:</span> {prescription.diagnosis}</div>
              {prescription.followUpDate && (
                <div><span className="font-medium">Follow-up:</span> {formatDateForDisplay(prescription.followUpDate)}</div>
              )}
            </div>
          </div>
        </div>

        <div>
          <h4 className="font-semibold mb-2">Prescribed Medicines</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Medicine</TableHead>
                <TableHead>Dosage</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Days</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {prescription.medicines.map((medicine) => (
                <TableRow key={medicine.id}>
                  <TableCell>{medicine.name}</TableCell>
                  <TableCell>{medicine.dosage}</TableCell>
                  <TableCell>{medicine.frequency}</TableCell>
                  <TableCell>{medicine.days || "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {prescription.advice && <p className="text-sm"><span className="font-medium">Advice:</span> {prescription.advice}</p>}
        {prescription.notes && <p className="text-sm"><span className="font-medium">Notes:</span> {prescription.notes}</p>}
      </div>

      <div className="flex gap-2">
        <Button onClick={() => printPrescription(prescription)}>
          <Download className="h-4 w-4 mr-2" />
          Download / Print
        </Button>
      </div>
    </DialogContent>
  )

  if (isCreating) {
    return (
      <CreatePrescriptionPage
        patient={currentPatient}
        mode={currentPatient ? "queue" : "standalone"}
        initialDraft={consultationDraft || undefined}
        initialPrescription={formDraft || undefined}
        isEditing={Boolean(editingPrescription)}
        onSave={handleSavePrescription}
      />
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Prescription Management</h2>
          <p className="text-muted-foreground">Create, view, and download prescriptions</p>
        </div>
        <Button onClick={handleCreateNew}>
          <Plus className="h-4 w-4 mr-2" />
          New Prescription
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Prescriptions</CardTitle>
          <CardDescription>Your latest prescriptions</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="relative mb-4">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by patient or diagnosis..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8"
            />
          </div>
          <div className="mb-4">
            <Select value={selectedAppointmentId} onValueChange={setSelectedAppointmentId}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by appointment" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All appointments</SelectItem>
                {appointmentOptions.map((appointment) => (
                  <SelectItem key={appointment.id} value={appointment.id}>
                    {appointment.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading prescriptions...
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Appointment</TableHead>
                  <TableHead>Diagnosis</TableHead>
                  <TableHead>Medicines</TableHead>
                  <TableHead>Follow-up</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPrescriptions.map((prescription) => (
                  <TableRow key={prescription.id}>
                    <TableCell>{formatDateForDisplay(prescription.date)}</TableCell>
                    <TableCell>
                      <div>
                        <div className="font-medium">{prescription.patientName}</div>
                        <div className="text-sm text-muted-foreground">{prescription.patientAge} years</div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {prescription.appointmentId ? (
                        <div>
                          <div className="font-medium">{prescription.appointmentTime || "--:--"}</div>
                          <div className="text-xs text-muted-foreground">
                            {prescription.appointmentDate ? formatDateForDisplay(prescription.appointmentDate) : "Unknown date"}
                          </div>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">Not linked</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs truncate">{prescription.diagnosis}</TableCell>
                    <TableCell><Badge variant="outline">{prescription.medicines.length} medicines</Badge></TableCell>
                    <TableCell>{prescription.followUpDate ? formatDateForDisplay(prescription.followUpDate) : "None"}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEditingPrescription(prescription)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button variant="ghost" size="sm"><Eye className="h-4 w-4" /></Button>
                          </DialogTrigger>
                          <PrescriptionDialog prescription={prescription} />
                        </Dialog>
                        <Button variant="ghost" size="sm" onClick={() => printPrescription(prescription)}>
                          <Download className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {!isLoading && filteredPrescriptions.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">No prescriptions found.</div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
