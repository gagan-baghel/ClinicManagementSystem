"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Calendar, Clock, Plus, Phone, Loader2, RefreshCw } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/hooks/use-toast"
import { api } from "@/lib/api-client"
import { normalizeIndianPhone } from "@/lib/india"
import { formatReasonLabel, formatStatusLabel } from "@/lib/utils"

type AppointmentStatus = "Scheduled" | "Arrived" | "InQueue" | "InProgress" | "OnHold" | "NoShow" | "Completed" | "Cancelled"

interface DoctorOption {
  id: string
  name: string
  email: string
}

interface PatientOption {
  id: string
  name: string
  phone: string
  age: number
}

interface AppointmentRow {
  id: string
  patientId: string
  patientName: string
  patientContact: string
  doctorName: string
  doctorId: string
  date: string
  time: string
  reason: string
  status: AppointmentStatus
  hasPrescription: boolean
  arrivedAt?: string
  checkInTime?: string
  startedAt?: string
  completedAt?: string
}

interface AppointmentManagementProps {
  user: {
    id: string
    name: string
    role: "admin" | "receptionist" | "doctor"
    clinicId: string
  }
}

const CLINIC_OPEN_HOUR = 9
const CLINIC_CLOSE_HOUR = 18
const APPOINTMENT_SLOT_MINUTES = 15

function toLocalDateYYYYMMDD(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function toTimeHHMM(date: Date) {
  const hours = String(date.getHours()).padStart(2, "0")
  const minutes = String(date.getMinutes()).padStart(2, "0")
  return `${hours}:${minutes}`
}

function getNextClinicSlot(now = new Date()) {
  const slot = new Date(now)
  slot.setSeconds(0, 0)
  const roundedMinutes = Math.ceil(slot.getMinutes() / APPOINTMENT_SLOT_MINUTES) * APPOINTMENT_SLOT_MINUTES
  slot.setMinutes(roundedMinutes)

  if (slot.getHours() < CLINIC_OPEN_HOUR) {
    slot.setHours(CLINIC_OPEN_HOUR, 0, 0, 0)
  } else if (slot.getHours() >= CLINIC_CLOSE_HOUR) {
    slot.setDate(slot.getDate() + 1)
    slot.setHours(CLINIC_OPEN_HOUR, 0, 0, 0)
  }

  return {
    date: toLocalDateYYYYMMDD(slot),
    time: toTimeHHMM(slot),
  }
}

function getClinicTimeOptions(stepMinutes = APPOINTMENT_SLOT_MINUTES) {
  const options: string[] = []
  for (let hour = CLINIC_OPEN_HOUR; hour < CLINIC_CLOSE_HOUR; hour++) {
    for (let minute = 0; minute < 60; minute += stepMinutes) {
      options.push(`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`)
    }
  }
  return options
}

function getStatusColor(status: AppointmentStatus) {
  switch (status) {
    case "Scheduled":
      return "default"
    case "Arrived":
      return "secondary"
    case "InQueue":
      return "secondary"
    case "InProgress":
      return "default"
    case "Completed":
      return "default"
    case "OnHold":
      return "secondary"
    case "NoShow":
      return "destructive"
    case "Cancelled":
      return "destructive"
    default:
      return "default"
  }
}

function getPrescriptionActionLabel(hasPrescription: boolean) {
  return hasPrescription ? "Edit Prescription" : "Open Prescription"
}

function canCancelAppointment(role: AppointmentManagementProps["user"]["role"], status: AppointmentStatus) {
  if (status === "Cancelled" || status === "NoShow" || status === "Completed") return false

  if (role === "admin") {
    return status === "Scheduled" || status === "Arrived" || status === "InQueue" || status === "OnHold" || status === "InProgress"
  }

  if (role === "receptionist") {
    return status === "Scheduled" || status === "Arrived" || status === "InQueue" || status === "OnHold"
  }

  return false
}

export function AppointmentManagement({ user }: AppointmentManagementProps) {
  const { toast } = useToast()
  const router = useRouter()
  const [selectedDate, setSelectedDate] = useState(toLocalDateYYYYMMDD(new Date()))
  const [appointments, setAppointments] = useState<AppointmentRow[]>([])
  const [doctors, setDoctors] = useState<DoctorOption[]>([])
  const [patients, setPatients] = useState<PatientOption[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isCheckingOutId, setIsCheckingOutId] = useState<string | null>(null)
  const [isCompletingId, setIsCompletingId] = useState<string | null>(null)
  const [isCancellingId, setIsCancellingId] = useState<string | null>(null)
  const [pendingNoPrescriptionId, setPendingNoPrescriptionId] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<AppointmentRow | null>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)

  const [selectedPatient, setSelectedPatient] = useState("")
  const [selectedDoctor, setSelectedDoctor] = useState("")
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState("")
  const [appointmentDate, setAppointmentDate] = useState("")
  const [appointmentTime, setAppointmentTime] = useState("")
  const [reason, setReason] = useState("")
  const [priority, setPriority] = useState<"Normal" | "Urgent">("Normal")
  const [emergencyOverride, setEmergencyOverride] = useState(false)

  const [quickRegister, setQuickRegister] = useState(false)
  const [quickName, setQuickName] = useState("")
  const [quickPhone, setQuickPhone] = useState("")
  const [quickAge, setQuickAge] = useState("30")
  const [quickGender, setQuickGender] = useState<"Male" | "Female" | "Other">("Male")
  const clinicTimeOptions = useMemo(() => getClinicTimeOptions(), [])
  const selectedDoctorOption = useMemo(
    () => doctors.find((doctor) => doctor.id === selectedDoctor) || null,
    [doctors, selectedDoctor],
  )
  const selectedDoctorFilterOption = useMemo(
    () => doctors.find((doctor) => doctor.id === selectedDoctorFilter) || null,
    [doctors, selectedDoctorFilter],
  )
  const didAutoAlignDateRef = useRef(false)

  const fetchDoctors = useCallback(async () => {
    const response = await api.doctors.getAll()
    if (!response.data || response.error) return
    const doctorList = Array.isArray(response.data) ? response.data : []
    setDoctors(doctorList)
    if (doctorList.length > 0) {
      setSelectedDoctor((current) => current || doctorList[0].id)
      setSelectedDoctorFilter((current) => current || doctorList[0].id)
    }
  }, [])

  const fetchPatients = useCallback(async () => {
    const response = await api.patients.getAll({ limit: 200 })
    if (!response.data || response.error) return
    const patientList = Array.isArray(response.data) ? response.data : []
    setPatients(
      patientList.map((p: any) => ({
        id: p.id,
        name: p.name,
        phone: p.phone,
        age: p.age,
      })),
    )
  }, [])

  const fetchAppointments = useCallback(async () => {
    setIsLoading(true)

    if (user.role !== "doctor" && !selectedDoctorFilter) {
      setAppointments([])
      setIsLoading(false)
      return
    }

    const response = await api.appointments.getAll({
      date: selectedDate,
      doctorId: user.role === "doctor" ? user.id : selectedDoctorFilter,
      limit: 120,
    })

    if (!response.data || response.error) {
      toast({
        title: "Failed to load appointments",
        description: response.error || "Please try again.",
        variant: "destructive",
      })
      setAppointments([])
      setIsLoading(false)
      return
    }

    const doctorNameById = new Map(doctors.map((doctor) => [doctor.id, doctor.name]))
    const list = Array.isArray(response.data) ? response.data : []
    setAppointments(
      list.map((apt: any) => ({
        id: apt.id,
        patientId: apt.patientId,
        patientName: apt.patient?.name || "Unknown",
        patientContact: apt.patient?.phone || "-",
        doctorName: apt.doctor?.name || doctorNameById.get(apt.doctorId) || "Unassigned",
        doctorId: apt.doctorId,
        date: toLocalDateYYYYMMDD(new Date(apt.date)),
        time: apt.time,
        reason: apt.reason || "Consultation",
        status: apt.status,
        hasPrescription: Boolean(apt.encounter?.prescription?.id),
        arrivedAt: apt.arrivedAt || undefined,
        checkInTime: apt.checkInTime || undefined,
        startedAt: apt.startedAt || undefined,
        completedAt: apt.completedAt || undefined,
      })),
    )
    setIsLoading(false)
  }, [doctors, selectedDate, selectedDoctorFilter, toast, user.id, user.role])

  const applyAppointmentUpdate = useCallback((nextAppointment: any) => {
    if (!nextAppointment?.id) return

    setAppointments((current) =>
      current.map((appointment) => {
        if (appointment.id !== nextAppointment.id) return appointment

        return {
          ...appointment,
          patientName: nextAppointment.patient?.name || appointment.patientName,
          patientContact: nextAppointment.patient?.phone || appointment.patientContact,
          date: nextAppointment.date ? toLocalDateYYYYMMDD(new Date(nextAppointment.date)) : appointment.date,
          time: nextAppointment.time || appointment.time,
          reason: nextAppointment.reason || appointment.reason,
          status: (nextAppointment.status as AppointmentStatus) || appointment.status,
          hasPrescription: nextAppointment.encounter?.prescription?.id
            ? true
            : appointment.hasPrescription,
          arrivedAt: nextAppointment.arrivedAt || appointment.arrivedAt,
          checkInTime: nextAppointment.checkInTime || appointment.checkInTime,
          startedAt: nextAppointment.startedAt || appointment.startedAt,
          completedAt: nextAppointment.completedAt || appointment.completedAt,
        }
      }),
    )
  }, [])

  useEffect(() => {
    if (user.role === "doctor") return
    fetchDoctors()
    fetchPatients()
  }, [fetchDoctors, fetchPatients, user.role])

  useEffect(() => {
    fetchAppointments()
  }, [fetchAppointments])

  useEffect(() => {
    if (didAutoAlignDateRef.current) return
    if (isLoading) return
    if (user.role !== "doctor" && !selectedDoctorFilter) return
    if (appointments.length > 0) {
      didAutoAlignDateRef.current = true
      return
    }

    const alignDateWithAvailableAppointments = async () => {
      const response = await api.appointments.getAll({
        doctorId: user.role === "doctor" ? user.id : selectedDoctorFilter,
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

    void alignDateWithAvailableAppointments()
  }, [appointments.length, isLoading, selectedDate, selectedDoctorFilter, user.id, user.role])

  const resetCreateForm = () => {
    const slot = getNextClinicSlot()
    setSelectedPatient("")
    setSelectedDoctor(doctors[0]?.id || "")
    setAppointmentDate(slot.date)
    setAppointmentTime(slot.time)
    setReason("")
    setPriority("Normal")
    setEmergencyOverride(false)
    setQuickRegister(false)
    setQuickName("")
    setQuickPhone("")
    setQuickAge("30")
    setQuickGender("Male")
  }

  const handleSchedule = async () => {
    if (!selectedDoctor || !appointmentDate || !appointmentTime || !reason.trim()) {
      toast({
        title: "Missing information",
        description: "Please fill all required appointment fields.",
        variant: "destructive",
      })
      return
    }

    if (emergencyOverride && priority !== "Urgent") {
      toast({
        title: "Emergency override requires urgent priority",
        description: "Set priority to Urgent to schedule outside standard clinic hours.",
        variant: "destructive",
      })
      return
    }

    if (!selectedPatient && !quickRegister) {
      toast({
        title: "Patient required",
        description: "Select existing patient or enable quick registration.",
        variant: "destructive",
      })
      return
    }

    if (quickRegister && (!quickName.trim() || !quickPhone.trim())) {
      toast({
        title: "Quick registration incomplete",
        description: "Name and phone are required for quick registration.",
        variant: "destructive",
      })
      return
    }

    setIsSaving(true)
    let patientIdToUse = selectedPatient

    if (!patientIdToUse && quickRegister) {
      const normalizedQuickPhone = normalizeIndianPhone(quickPhone)
      if (!normalizedQuickPhone) {
        setIsSaving(false)
        toast({
          title: "Invalid phone number",
          description: "Use a valid mobile number (for India: +91XXXXXXXXXX or 10 digits starting with 6-9).",
          variant: "destructive",
        })
        return
      }

      const quickParsedAge = Number.parseInt(quickAge || "30", 10)
      if (!Number.isFinite(quickParsedAge) || quickParsedAge < 0 || quickParsedAge > 150) {
        setIsSaving(false)
        toast({
          title: "Invalid age",
          description: "Enter a valid age between 0 and 150 for quick registration.",
          variant: "destructive",
        })
        return
      }

      const createPatientRes = await api.patients.create({
        name: quickName.trim(),
        age: quickParsedAge,
        gender: quickGender,
        phone: normalizedQuickPhone,
      })

      if (createPatientRes.error || !createPatientRes.data) {
        setIsSaving(false)
        toast({
          title: "Failed to quick register patient",
          description: createPatientRes.error || "Please try again.",
          variant: "destructive",
        })
        return
      }

      patientIdToUse = (createPatientRes.data as any).id
      await fetchPatients()
    }

    const response = await api.appointments.create({
      patientId: patientIdToUse,
      doctorId: selectedDoctor,
      date: appointmentDate,
      time: appointmentTime,
      type: "Consultation",
      reason: reason.trim(),
      priority,
      emergencyOverride,
    })
    setIsSaving(false)

    if (response.error) {
      toast({
        title: "Failed to schedule appointment",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Appointment scheduled",
      description: quickRegister
        ? "Patient quick-registered and appointment scheduled."
        : "Patient has been assigned to the selected doctor.",
    })
    setSelectedDate(appointmentDate)
    setDialogOpen(false)
    resetCreateForm()
    fetchAppointments()
  }

  const handleCheckout = async (appointmentId: string) => {
    setIsCheckingOutId(appointmentId)
    const response = await api.billing.checkout(appointmentId)
    setIsCheckingOutId(null)

    if (response.error || !response.data) {
      toast({
        title: "Checkout failed",
        description: response.error || "Could not create bill draft.",
        variant: "destructive",
      })
      return
    }

    const payload = response.data as any
    toast({
      title: payload.created ? "Bill draft created" : "Existing bill found",
      description: `Bill #${payload.bill?.id || ""} ready in Billing.`,
    })
    router.push("/billing")
  }

  const handleCancelAppointment = async () => {
    if (!cancelTarget) return
    const reason = cancelReason.trim()
    if (reason.length < 3) {
      toast({
        title: "Reason required",
        description: "Please enter a short cancellation reason.",
        variant: "destructive",
      })
      return
    }

    setIsCancellingId(cancelTarget.id)
    const response = await api.appointments.cancel(cancelTarget.id, reason)
    setIsCancellingId(null)

    if (response.error) {
      toast({
        title: "Failed to cancel appointment",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Appointment cancelled",
      description: "Cancellation reason has been recorded.",
    })
    applyAppointmentUpdate(response.data)
    setCancelTarget(null)
    setCancelReason("")
    void fetchAppointments()
  }

  const handleMarkNoShow = async (appointmentId: string, expectedCurrentStatus: AppointmentStatus) => {
    const response = await api.appointments.updateStatus(appointmentId, "NoShow", expectedCurrentStatus)
    if (response.error) {
      toast({
        title: "Unable to mark no-show",
        description: response.error,
        variant: "destructive",
      })
      return
    }
    toast({
      title: "Marked as no-show",
      description: "This visit is closed as no-show.",
    })
    applyAppointmentUpdate(response.data)
    void fetchAppointments()
  }

  const handleMarkDiagnosisComplete = async (appointmentId: string) => {
    setIsCompletingId(appointmentId)
    const response = await api.appointments.updateStatus(appointmentId, "Completed", "InProgress")
    setIsCompletingId(null)
    if (response.error) {
      if (response.error.includes("before saving prescription")) {
        setPendingNoPrescriptionId(appointmentId)
        return
      }
      toast({
        title: "Failed to mark complete",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Diagnosis marked complete",
      description: "Reception can now send the next patient.",
    })
    applyAppointmentUpdate(response.data)
    void fetchAppointments()
  }

  const handleDoctorStatusMove = async (
    appointmentId: string,
    status: AppointmentStatus,
    expectedCurrentStatus: AppointmentStatus,
    successTitle: string,
    successDescription: string,
  ) => {
    const response = await api.appointments.updateStatus(appointmentId, status, expectedCurrentStatus)
    if (response.error) {
      toast({
        title: "Status update blocked",
        description: response.error,
        variant: "destructive",
      })
      return
    }
    toast({
      title: successTitle,
      description: successDescription,
    })
    applyAppointmentUpdate(response.data)
    void fetchAppointments()
  }

  const handleCompleteWithoutPrescription = async () => {
    if (!pendingNoPrescriptionId) return
    const appointmentId = pendingNoPrescriptionId
    setPendingNoPrescriptionId(null)
    setIsCompletingId(appointmentId)
    const response = await api.appointments.updateStatus(appointmentId, "Completed", "InProgress", true)
    setIsCompletingId(null)

    if (response.error) {
      toast({
        title: "Failed to mark complete",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Diagnosis marked complete",
      description: "Completed without prescription. Reception can send next patient.",
    })
    applyAppointmentUpdate(response.data)
    void fetchAppointments()
  }

  const openPrescription = (appointment: AppointmentRow) => {
    router.push(`/prescriptions?patientId=${appointment.patientId}&appointmentId=${appointment.id}`)
  }

  const todayAppointments = appointments
  const sortedAppointments = [...todayAppointments].sort((a, b) => {
    const weight = (status: AppointmentStatus) =>
      status === "InProgress" ? 0 :
      status === "InQueue" ? 1 :
      status === "Arrived" ? 2 :
      status === "OnHold" ? 3 :
      status === "Scheduled" ? 4 :
      status === "Completed" ? 5 :
      status === "NoShow" ? 6 : 7
    const weightDelta = weight(a.status) - weight(b.status)
    if (weightDelta !== 0) return weightDelta
    const liveA = a.checkInTime || a.arrivedAt || a.startedAt || a.time
    const liveB = b.checkInTime || b.arrivedAt || b.startedAt || b.time
    return String(liveA).localeCompare(String(liveB))
  })

  const scheduledCount = todayAppointments.filter((a) => a.status === "Scheduled").length
  const inQueueCount = todayAppointments.filter((a) => a.status === "InQueue" || a.status === "Arrived" || a.status === "OnHold").length
  const completedCount = todayAppointments.filter((a) => a.status === "Completed").length

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Appointment Management</h2>
          <p className="text-muted-foreground">Assign patients to doctors and manage flow</p>
        </div>
        {user.role !== "doctor" && (
          <Dialog
            open={dialogOpen}
            onOpenChange={(open) => {
              setDialogOpen(open)
              if (open) {
                const slot = getNextClinicSlot()
                setSelectedDoctor(doctors[0]?.id || "")
                setAppointmentDate(slot.date)
                setAppointmentTime(slot.time)
              }
            }}
          >
            <DialogTrigger asChild>
              <Button className="w-full sm:w-auto">
                <Plus className="h-4 w-4 mr-2" />
                New Appointment
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[88vh] max-w-5xl overflow-hidden p-0">
              <DialogHeader className="border-b border-border/70 px-6 py-5">
                <DialogTitle>Schedule New Appointment</DialogTitle>
                <DialogDescription>Assign patient to a doctor and keep the visit flow ready for check-in.</DialogDescription>
              </DialogHeader>
              <div className="grid max-h-[calc(88vh-154px)] gap-0 lg:grid-cols-[1.15fr_0.85fr]">
                <div className="overflow-y-auto px-6 py-5">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label>Patient *</Label>
                        <label className="text-xs text-muted-foreground flex items-center gap-1">
                          <input type="checkbox" checked={quickRegister} onChange={(e) => setQuickRegister(e.target.checked)} />
                          Quick registration
                        </label>
                      </div>
                      {!quickRegister ? (
                        <Select value={selectedPatient} onValueChange={setSelectedPatient}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select patient" />
                          </SelectTrigger>
                          <SelectContent>
                            {patients.map((patient) => (
                              <SelectItem key={patient.id} value={patient.id}>
                                {patient.name} ({patient.phone})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                          <Input placeholder="Patient name *" value={quickName} onChange={(e) => setQuickName(e.target.value)} />
                          <Input placeholder="Phone *" value={quickPhone} onChange={(e) => setQuickPhone(e.target.value)} />
                          <Input type="number" placeholder="Age" value={quickAge} onChange={(e) => setQuickAge(e.target.value)} />
                          <Select value={quickGender} onValueChange={(v: "Male" | "Female" | "Other") => setQuickGender(v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Male">Male</SelectItem>
                              <SelectItem value="Female">Female</SelectItem>
                              <SelectItem value="Other">Other</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label>Doctor *</Label>
                      <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select doctor" />
                        </SelectTrigger>
                        <SelectContent>
                          {doctors.map((doctor) => (
                            <SelectItem key={doctor.id} value={doctor.id}>
                              {doctor.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label>Date *</Label>
                        <Input
                          type="date"
                          value={appointmentDate}
                          onChange={(e) => setAppointmentDate(e.target.value)}
                          min={toLocalDateYYYYMMDD(new Date())}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Time *</Label>
                        {emergencyOverride ? (
                          <Input
                            type="time"
                            value={appointmentTime}
                            onChange={(e) => setAppointmentTime(e.target.value)}
                          />
                        ) : (
                          <Select value={appointmentTime} onValueChange={setAppointmentTime}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select time" />
                            </SelectTrigger>
                            <SelectContent>
                              {clinicTimeOptions.map((slot) => (
                                <SelectItem key={slot} value={slot}>
                                  {slot}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Priority</Label>
                      <Select value={priority} onValueChange={(value: "Normal" | "Urgent") => setPriority(value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Normal">Normal</SelectItem>
                          <SelectItem value="Urgent">Urgent</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <label className="text-xs text-muted-foreground flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={emergencyOverride}
                        onChange={(e) => setEmergencyOverride(e.target.checked)}
                      />
                      Emergency case (allow outside 09:00-18:00, urgent only)
                    </label>

                    <div className="space-y-2">
                      <Label>Reason for Visit *</Label>
                      <Textarea
                        placeholder="Enter reason for appointment"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        rows={4}
                      />
                    </div>
                  </div>
                </div>
                <aside className="overflow-y-auto border-t border-border/70 bg-muted/20 px-6 py-5 lg:border-l lg:border-t-0">
                  <div className="space-y-4 lg:sticky lg:top-0">
                    <div className="rounded-xl border border-border/70 bg-background/90 p-4">
                      <p className="text-sm font-semibold text-foreground">Visit preview</p>
                      <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                        <div className="flex justify-between gap-3">
                          <span>Patient</span>
                          <span className="text-right font-medium text-foreground">
                            {quickRegister ? quickName || "Quick registration" : patients.find((patient) => patient.id === selectedPatient)?.name || "Not selected"}
                          </span>
                        </div>
                        <div className="flex justify-between gap-3">
                          <span>Doctor</span>
                          <span className="text-right font-medium text-foreground">{selectedDoctorOption?.name || "Not selected"}</span>
                        </div>
                        <div className="flex justify-between gap-3">
                          <span>Priority</span>
                          <span className="text-right font-medium text-foreground">{priority}</span>
                        </div>
                        <div className="flex justify-between gap-3">
                          <span>Scheduled slot</span>
                          <span className="text-right font-medium text-foreground">{appointmentDate || "-"} {appointmentTime || ""}</span>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/70 bg-background/90 p-4 text-sm text-muted-foreground">
                      Use this form to prepare the full visit in one pass so reception can check in and queue the patient without reopening the dialog.
                    </div>
                  </div>
                </aside>
              </div>
              <div className="border-t border-border/70 bg-background/95 px-6 py-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleSchedule} disabled={isSaving}>
                    {isSaving ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Scheduling...
                      </>
                    ) : (
                      "Schedule Appointment"
                    )}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {user.role !== "doctor" && doctors.length > 0 && (
        <div className="space-y-1">
          <Label className="text-xs">Doctor Appointments</Label>
          <div className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl bg-muted p-1">
            {doctors.map((doctor) => (
              <Button
                key={doctor.id}
                type="button"
                size="sm"
                variant={selectedDoctorFilter === doctor.id ? "default" : "ghost"}
                onClick={() => setSelectedDoctorFilter(doctor.id)}
                className={`rounded-xl whitespace-nowrap ${selectedDoctorFilter === doctor.id ? "shadow-sm" : "opacity-80 hover:opacity-100"}`}
              >
                {doctor.name}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Today's Total</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{todayAppointments.length}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Scheduled</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{scheduledCount}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">In Queue</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{inQueueCount}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Completed</CardTitle></CardHeader>
          <CardContent><div className="text-2xl font-bold">{completedCount}</div></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <CardTitle>Appointments</CardTitle>
              <CardDescription>
                {user.role !== "doctor" && selectedDoctorFilterOption
                  ? `Manage ${selectedDoctorFilterOption.name}'s appointments and queue handoff`
                  : "Manage daily appointments and queue handoff"}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Calendar className="h-4 w-4" />
              <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="w-full sm:w-auto" />
              <Button variant="outline" onClick={fetchAppointments} disabled={isLoading}>
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span className="ml-2">Refresh</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading appointments...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[80px]">Time</TableHead>
                    <TableHead className="min-w-[150px]">Patient</TableHead>
                    <TableHead className="min-w-[140px]">Doctor</TableHead>
                    <TableHead className="min-w-[180px]">Reason</TableHead>
                    <TableHead className="min-w-[120px]">Status</TableHead>
                    <TableHead className="min-w-[180px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedAppointments.map((appointment) => (
                    <TableRow key={appointment.id}>
                      <TableCell className="font-medium">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4" />
                            {appointment.time}
                          </div>
                          {(appointment.checkInTime || appointment.startedAt || appointment.completedAt) ? (
                            <div className="space-y-0.5 text-xs text-muted-foreground">
                              {appointment.checkInTime ? <div>Arrived: {new Date(appointment.checkInTime).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</div> : null}
                              {appointment.startedAt ? <div>Started: {new Date(appointment.startedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</div> : null}
                              {appointment.completedAt ? <div>Ended: {new Date(appointment.completedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</div> : null}
                            </div>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div>
                          <div className="font-medium">{appointment.patientName}</div>
                          <div className="text-sm text-muted-foreground flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {appointment.patientContact}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{appointment.doctorName}</TableCell>
                      <TableCell>{formatReasonLabel(appointment.reason)}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusColor(appointment.status)}>{formatStatusLabel(appointment.status)}</Badge>
                      </TableCell>
                      <TableCell>
                        {user.role === "doctor" ? (
                          <div className="flex gap-2">
                            <Button size="sm" variant="outline" onClick={() => openPrescription(appointment)}>
                              {getPrescriptionActionLabel(appointment.hasPrescription)}
                            </Button>
                            {appointment.status === "InProgress" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={isCompletingId === appointment.id}
                                onClick={() => handleMarkDiagnosisComplete(appointment.id)}
                              >
                                {isCompletingId === appointment.id ? "Completing..." : "Complete"}
                              </Button>
                            )}
                            {appointment.status === "InProgress" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  handleDoctorStatusMove(
                                    appointment.id,
                                    "OnHold",
                                    "InProgress",
                                    "Consultation on hold",
                                    "Patient moved to hold state.",
                                  )
                                }
                              >
                                Hold
                              </Button>
                            )}
                            {appointment.status === "OnHold" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  handleDoctorStatusMove(
                                    appointment.id,
                                    "InProgress",
                                    "OnHold",
                                    "Consultation resumed",
                                    "Patient moved back to active consultation.",
                                  )
                                }
                              >
                                Resume
                              </Button>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {appointment.status === "Completed" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isCheckingOutId === appointment.id}
                                onClick={() => handleCheckout(appointment.id)}
                              >
                                {isCheckingOutId === appointment.id ? "Processing..." : "Go to Billing"}
                              </Button>
                            ) : (
                              <>
                                {(appointment.status === "Scheduled" || appointment.status === "Arrived" || appointment.status === "InQueue") && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => handleMarkNoShow(appointment.id, appointment.status)}
                                  >
                                    Mark No-show
                                  </Button>
                                )}
                                {canCancelAppointment(user.role, appointment.status) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={isCancellingId === appointment.id}
                                    onClick={() => {
                                      setCancelTarget(appointment)
                                      setCancelReason("")
                                    }}
                                  >
                                    {isCancellingId === appointment.id ? "Cancelling..." : "Cancel"}
                                  </Button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {appointments.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  {user.role !== "doctor" && selectedDoctorFilterOption
                    ? `No appointments found for ${selectedDoctorFilterOption.name} on the selected date.`
                    : "No appointments found for selected date."}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={Boolean(cancelTarget)} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel appointment?</AlertDialogTitle>
            <AlertDialogDescription>
              This action records cancellation in audit history and removes patient from active queue.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Cancellation reason *</Label>
            <Textarea
              id="cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Patient requested reschedule"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction onClick={handleCancelAppointment}>
              Confirm Cancel
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(pendingNoPrescriptionId)} onOpenChange={(open) => !open && setPendingNoPrescriptionId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Complete without prescription?</AlertDialogTitle>
            <AlertDialogDescription>
              No prescription is saved for this patient yet. You can still mark diagnosis complete if medicine is not required.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction onClick={handleCompleteWithoutPrescription}>
              Mark Complete (No Prescription)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
