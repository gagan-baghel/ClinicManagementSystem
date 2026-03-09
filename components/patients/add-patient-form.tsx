"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Plus, X, Loader2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { api } from "@/lib/api-client"
import { normalizeIndianPhone } from "@/lib/india"

interface DoctorOption {
  id: string
  name: string
  email?: string
}

interface ExistingPatient {
  id: string
  name: string
  phone: string
}

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]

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

export function AddPatientForm() {
  const { toast } = useToast()
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isLoadingDoctors, setIsLoadingDoctors] = useState(true)
  const [allergies, setAllergies] = useState<string[]>([])
  const [newAllergy, setNewAllergy] = useState("")
  const [doctors, setDoctors] = useState<DoctorOption[]>([])
  const [createdPatient, setCreatedPatient] = useState<ExistingPatient | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [submitMode, setSubmitMode] = useState<"save" | "queue">("save")
  const defaultSlot = getNextClinicSlot()
  const clinicTimeOptions = useMemo(() => getClinicTimeOptions(), [])

  const [formData, setFormData] = useState({
    name: "",
    age: "",
    gender: "Male",
    phone: "",
    email: "",
    address: "",
    bloodGroup: "",
    notes: "",
    insuranceProvider: "",
    insurancePolicyNumber: "",
    insuranceValidUntil: "",
  })

  const [appointmentData, setAppointmentData] = useState({
    doctorId: "",
    date: defaultSlot.date,
    time: defaultSlot.time,
    reason: "",
    priority: "Normal",
    emergencyOverride: false,
    enabled: true,
  })

  useEffect(() => {
    const loadDoctors = async () => {
      setIsLoadingDoctors(true)
      const response = await api.doctors.getAll()
      if (response.error || !response.data) {
        toast({
          title: "Failed to load doctors",
          description: response.error || "Please try again.",
          variant: "destructive",
        })
        setDoctors([])
      } else {
        const loaded = Array.isArray(response.data) ? (response.data as DoctorOption[]) : []
        setDoctors(loaded)
        if (loaded.length > 0) {
          setAppointmentData((prev) => ({
            ...prev,
            doctorId: prev.doctorId || loaded[0].id,
          }))
        }
      }
      setIsLoadingDoctors(false)
    }

    loadDoctors()
  }, [toast])

  const canBookAppointment = useMemo(() => {
    return (
      appointmentData.enabled &&
      appointmentData.doctorId &&
      appointmentData.date &&
      appointmentData.time
    )
  }, [appointmentData])

  const resetForm = () => {
    const slot = getNextClinicSlot()
    setFormData({
      name: "",
      age: "",
      gender: "Male",
      phone: "",
      email: "",
      address: "",
      bloodGroup: "",
      notes: "",
      insuranceProvider: "",
      insurancePolicyNumber: "",
      insuranceValidUntil: "",
    })
    setAllergies([])
    setNewAllergy("")
    setAppointmentData({
      doctorId: doctors[0]?.id || "",
      date: slot.date,
      time: slot.time,
      reason: "",
      priority: "Normal",
      emergencyOverride: false,
      enabled: true,
    })
    setShowAdvanced(false)
    setSubmitMode("save")
  }

  const addAllergy = () => {
    const value = newAllergy.trim()
    if (!value || allergies.includes(value)) return
    setAllergies((prev) => [...prev, value])
    setNewAllergy("")
  }

  const removeAllergy = (allergy: string) => {
    setAllergies((prev) => prev.filter((a) => a !== allergy))
  }

  const createQueuedAppointmentForPatient = async (patientId: string) => {
    if (!canBookAppointment) return { ok: true }

    if (appointmentData.emergencyOverride && appointmentData.priority !== "Urgent") {
      return { ok: false, error: "Emergency override is allowed only for urgent appointments." }
    }

    const response = await api.appointments.create({
      patientId,
      doctorId: appointmentData.doctorId,
      date: appointmentData.date,
      time: appointmentData.time,
      type: "Consultation",
      reason: appointmentData.reason || undefined,
      priority: appointmentData.priority,
      emergencyOverride: appointmentData.emergencyOverride,
    })

    if (response.error || !response.data) {
      return { ok: false, error: response.error }
    }

    const appointment = response.data as any
    const queueRes = await api.appointments.updateStatus(appointment.id, "InQueue", "Scheduled")
    if (queueRes.error) {
      return { ok: false, error: queueRes.error }
    }

    return { ok: true, appointmentId: appointment.id }
  }

  const executeSubmit = async (mode: "save" | "queue") => {
    setSubmitMode(mode)

    if (!formData.name || !formData.age || !formData.phone || !formData.gender) {
      toast({
        title: "Missing required fields",
        description: "Name, age, gender and phone are required.",
        variant: "destructive",
      })
      return
    }

    const normalizedPhone = normalizeIndianPhone(formData.phone)
    if (!normalizedPhone) {
      toast({
        title: "Invalid phone number",
        description: "Use a valid mobile number (for India: +91XXXXXXXXXX or 10 digits starting with 6-9).",
        variant: "destructive",
      })
      return
    }

    setIsSubmitting(true)
    if (mode === "queue" && !canBookAppointment) {
      setIsSubmitting(false)
      toast({
        title: "Appointment details required",
        description: "Select doctor, date, and time to send patient directly to queue.",
        variant: "destructive",
      })
      return
    }

    const parsedAge = Number.parseInt(formData.age, 10)
    if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 150) {
      setIsSubmitting(false)
      toast({
        title: "Invalid age",
        description: "Please enter a valid age between 0 and 150.",
        variant: "destructive",
      })
      return
    }

    const createRes = await api.patients.create({
      name: formData.name,
      age: parsedAge,
      gender: formData.gender,
      phone: normalizedPhone,
      address: formData.address || undefined,
      bloodGroup: formData.bloodGroup || undefined,
      allergies,
      email: formData.email || undefined,
      notes: formData.notes || undefined,
      insuranceInfo:
        formData.insuranceProvider && formData.insurancePolicyNumber
          ? {
            provider: formData.insuranceProvider,
            policyNumber: formData.insurancePolicyNumber,
            validUntil: formData.insuranceValidUntil || undefined,
          }
          : undefined,
    })

    if (createRes.error || !createRes.data) {
      setIsSubmitting(false)
      const errorText = createRes.error || "Please try again."
      if (createRes.status === 409 || errorText.toLowerCase().includes("already exists")) {
        toast({
          title: "Duplicate patient",
          description: "A patient with this phone number already exists.",
          variant: "destructive",
        })
      } else {
        toast({
          title: "Failed to add patient",
          description: errorText,
          variant: "destructive",
        })
      }
      return
    }

    const created = createRes.data as any
    const appointmentResult =
      mode === "queue"
        ? await createQueuedAppointmentForPatient(created.id)
        : { ok: true as const }

    if (!appointmentResult.ok) {
      setIsSubmitting(false)
      toast({
        title: "Patient added, appointment failed",
        description: appointmentResult.error,
        variant: "destructive",
      })
      setCreatedPatient({ id: created.id, name: created.name, phone: created.phone })
      return
    }

    setCreatedPatient({ id: created.id, name: created.name, phone: created.phone })
    setIsSubmitting(false)
    toast({
      title: mode === "queue" ? "Patient queued successfully" : "Patient added successfully",
      description: mode === "queue"
        ? "Patient has been registered and added to doctor queue."
        : "Patient was added to the clinic records.",
    })
    resetForm()

    if (mode === "queue") {
      router.push("/appointments")
    } else {
      router.push(`/patients/${created.id}`)
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    await executeSubmit("save")
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Quick Patient Intake</h2>
        <p className="text-muted-foreground">Minimal fields first. Optional details can be added only if needed.</p>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Patient Information</CardTitle>
            <CardDescription>Step 1 of 3: capture required patient details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Full Name *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Enter patient's full name"
                  autoComplete="name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="age">Age *</Label>
                <Input
                  id="age"
                  type="number"
                  value={formData.age}
                  onChange={(e) => setFormData((prev) => ({ ...prev, age: e.target.value }))}
                  placeholder="Enter age"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Gender *</Label>
                <Select value={formData.gender} onValueChange={(value) => setFormData((prev) => ({ ...prev, gender: value }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Blood Group</Label>
                <Select
                  value={formData.bloodGroup || "none"}
                  onValueChange={(value) => setFormData((prev) => ({ ...prev, bloodGroup: value === "none" ? "" : value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select blood group" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not specified</SelectItem>
                    {bloodGroups.map((group) => (
                      <SelectItem key={group} value={group}>{group}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Contact Number *</Label>
                <Input
                  id="phone"
                  value={formData.phone}
                  onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="Enter phone number"
                  autoComplete="tel"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email (Optional)</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="patient@email.com"
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border border-dashed p-3">
              <div>
                <p className="text-sm font-medium">Step 2 of 3 (Optional): Advanced Details</p>
                <p className="text-xs text-muted-foreground">Address, allergies, insurance, and additional notes.</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowAdvanced((v) => !v)}>
                {showAdvanced ? "Hide Details" : "Show Details"}
              </Button>
            </div>

            {showAdvanced && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="address">Address</Label>
                  <Textarea
                    id="address"
                    value={formData.address}
                    onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Enter complete address"
                  />
                </div>

                <div className="space-y-2">
                  <Label>Allergies</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Add allergy"
                      value={newAllergy}
                      onChange={(e) => setNewAllergy(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          addAllergy()
                        }
                      }}
                    />
                    <Button type="button" onClick={addAllergy} size="sm">
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {allergies.map((allergy) => (
                      <Badge key={allergy} variant="destructive" className="text-xs">
                        {allergy}
                        <button type="button" onClick={() => removeAllergy(allergy)} className="ml-1">
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="notes">Additional Notes</Label>
                  <Textarea
                    id="notes"
                    value={formData.notes}
                    onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Any additional patient information"
                  />
                </div>

                <Card className="border-dashed">
                  <CardHeader>
                    <CardTitle className="text-base">Insurance Information (Optional)</CardTitle>
                    <CardDescription>Capture insurance details for billing workflow</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="insurance-provider">Insurance Provider</Label>
                        <Input
                          id="insurance-provider"
                          value={formData.insuranceProvider}
                          onChange={(e) => setFormData((prev) => ({ ...prev, insuranceProvider: e.target.value }))}
                          placeholder="e.g., ABC Health Insurance"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="insurance-policy">Policy Number</Label>
                        <Input
                          id="insurance-policy"
                          value={formData.insurancePolicyNumber}
                          onChange={(e) => setFormData((prev) => ({ ...prev, insurancePolicyNumber: e.target.value }))}
                          placeholder="Policy number"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="insurance-valid-until">Valid Until</Label>
                      <Input
                        id="insurance-valid-until"
                        type="date"
                        value={formData.insuranceValidUntil}
                        onChange={(e) => setFormData((prev) => ({ ...prev, insuranceValidUntil: e.target.value }))}
                      />
                    </div>
                  </CardContent>
                </Card>
              </>
            )}

            <Card className="border-dashed">
              <CardHeader>
                <CardTitle className="text-base">Step 3 of 3: Doctor Handoff</CardTitle>
                <CardDescription>Schedule now and optionally send directly to queue.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-2">
                  <input
                    id="enable-appointment"
                    type="checkbox"
                    checked={appointmentData.enabled}
                    onChange={(e) =>
                      setAppointmentData((prev) => ({
                        ...prev,
                        enabled: e.target.checked,
                        date: e.target.checked && !prev.date ? getNextClinicSlot().date : prev.date,
                        time: e.target.checked && !prev.time ? getNextClinicSlot().time : prev.time,
                      }))
                    }
                  />
                  <Label htmlFor="enable-appointment">Schedule appointment now</Label>
                </div>

                {appointmentData.enabled && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Doctor *</Label>
                      <Select
                        value={appointmentData.doctorId}
                        onValueChange={(value) => setAppointmentData((prev) => ({ ...prev, doctorId: value }))}
                        disabled={isLoadingDoctors}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={isLoadingDoctors ? "Loading doctors..." : "Select doctor"} />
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
                    <div className="space-y-2">
                      <Label>Date *</Label>
                      <Input
                        type="date"
                        value={appointmentData.date}
                        onChange={(e) => setAppointmentData((prev) => ({ ...prev, date: e.target.value }))}
                        min={toLocalDateYYYYMMDD(new Date())}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Time *</Label>
                      {appointmentData.emergencyOverride ? (
                        <Input
                          type="time"
                          value={appointmentData.time}
                          onChange={(e) => setAppointmentData((prev) => ({ ...prev, time: e.target.value }))}
                        />
                      ) : (
                        <Select
                          value={appointmentData.time}
                          onValueChange={(value) => setAppointmentData((prev) => ({ ...prev, time: value }))}
                        >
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
                    <div className="space-y-2">
                      <Label>Priority</Label>
                      <Select
                        value={appointmentData.priority}
                        onValueChange={(value) => setAppointmentData((prev) => ({ ...prev, priority: value }))}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Normal">Normal</SelectItem>
                          <SelectItem value="Urgent">Urgent</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <label className="text-xs text-muted-foreground flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={appointmentData.emergencyOverride}
                          onChange={(e) =>
                            setAppointmentData((prev) => ({
                              ...prev,
                              emergencyOverride: e.target.checked,
                            }))
                          }
                        />
                        Emergency case (allow outside 09:00-18:00, urgent only)
                      </label>
                    </div>
                    <div className="space-y-2 md:col-span-2">
                      <Label>Reason</Label>
                      <Input
                        value={appointmentData.reason}
                        onChange={(e) => setAppointmentData((prev) => ({ ...prev, reason: e.target.value }))}
                        placeholder="Reason for consultation"
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="flex gap-3">
              <Button
                type="button"
                disabled={isSubmitting || isLoadingDoctors}
                onClick={() => executeSubmit("queue")}
              >
                {isSubmitting && submitMode === "queue" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save & Send to Queue
              </Button>
              <Button type="submit" variant="outline" disabled={isSubmitting || isLoadingDoctors}>
                {isSubmitting && submitMode === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Patient Only
              </Button>
              <Button type="button" variant="outline" onClick={resetForm}>
                Reset
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  )
}
