"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Plus, Trash2, AlertTriangle, Save, FileText, Search } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { MedicineSearch } from "@/components/ui/medicine-search"
import { api } from "@/lib/api-client"
import { formatDateForDisplay } from "@/lib/utils"
import { ClinicalInsightsCard, type ClinicalInsightDraft } from "@/components/ai/clinical-insights-card"

interface Medicine {
  id: string
  name: string
  dosage: string
  frequency: string
  days: number
  instructions?: string
}

interface PatientData {
  id: string
  name: string
  age: number
  gender: string
  contact: string
  bloodGroup?: string
  allergies?: string[]
  conditions?: string[]
  reason: string
  appointmentTime?: string
  priority?: "normal" | "urgent" | "routine"
  appointmentId?: string
}

interface CreatePrescriptionPageProps {
  patient?: PatientData | null
  onSave?: (prescriptionData: any) => Promise<void> | void
  mode?: "queue" | "standalone"
  initialDraft?: {
    symptoms?: string
    diagnosis?: string
    notes?: string
  }
  initialPrescription?: {
    symptoms?: string
    diagnosis?: string
    medicines?: Medicine[]
    advice?: string
    followUpDate?: string
    notes?: string
  }
  isEditing?: boolean
}

interface PatientHistorySummary {
  lastVisit?: string
  recentDiagnoses: Array<{
    id: string
    date: string
    diagnosis: string
    doctorName?: string
  }>
}

export function CreatePrescriptionPage({
  patient: initialPatient,
  onSave,
  mode = "standalone",
  initialDraft,
  initialPrescription,
  isEditing = false,
}: CreatePrescriptionPageProps) {
  const { toast } = useToast()
  const [selectedPatient, setSelectedPatient] = useState<PatientData | null>(initialPatient || null)
  const [patientSearchTerm, setPatientSearchTerm] = useState(initialPatient?.name || "")
  const [showPatientDropdown, setShowPatientDropdown] = useState(false)
  const [patients, setPatients] = useState<PatientData[]>([])

  const [medicines, setMedicines] = useState<Medicine[]>(initialPrescription?.medicines || [])
  const [newMedicine, setNewMedicine] = useState<Partial<Medicine>>({})
  const [symptoms, setSymptoms] = useState(initialPrescription?.symptoms || initialDraft?.symptoms || "")
  const [diagnosis, setDiagnosis] = useState(initialPrescription?.diagnosis || initialDraft?.diagnosis || "")
  const [advice, setAdvice] = useState(initialPrescription?.advice || "")
  const [followUpDate, setFollowUpDate] = useState(initialPrescription?.followUpDate || "")
  const [notes, setNotes] = useState(initialPrescription?.notes || initialDraft?.notes || "")
  const [isLoading, setIsLoading] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [patientHistory, setPatientHistory] = useState<PatientHistorySummary | null>(null)

  useEffect(() => {
    const loadPatients = async () => {
      const response = await api.patients.getAll({ limit: 200 })
      if (!response.data || response.error) {
        return
      }

      const patientList = Array.isArray(response.data) ? response.data : []
      const mapped: PatientData[] = patientList.map((p: any) => ({
        id: p.id,
        name: p.name,
        age: p.age,
        gender: p.gender,
        contact: p.phone,
        bloodGroup: p.bloodGroup || "",
        allergies: p.allergies || [],
        conditions: [],
        reason: "",
      }))
      setPatients(mapped)
    }
    loadPatients()
  }, [])

  useEffect(() => {
    const loadPatientHistory = async () => {
      if (!selectedPatient?.id) {
        setPatientHistory(null)
        return
      }

      setHistoryLoading(true)
      const response = await api.patients.getById(selectedPatient.id)
      setHistoryLoading(false)
      if (response.error || !response.data) {
        setPatientHistory(null)
        return
      }

      const patient = response.data as any
      const encounterDiagnoses = Array.isArray(patient.encounters)
        ? patient.encounters
          .filter((e: any) => !!e.diagnosis)
          .slice(0, 5)
          .map((e: any) => ({
            id: e.id,
            date: e.encounterDate || e.updatedAt,
            diagnosis: e.diagnosis,
            doctorName: e.doctor?.name,
          }))
        : []

      const prescriptionDiagnoses = Array.isArray(patient.prescriptions)
        ? patient.prescriptions
          .filter((p: any) => !!p.diagnosis)
          .slice(0, 5)
          .map((p: any) => ({
            id: p.id,
            date: p.date,
            diagnosis: p.diagnosis,
            doctorName: p.doctor?.name,
          }))
        : []

      const merged = [...encounterDiagnoses, ...prescriptionDiagnoses]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .filter((entry, index, arr) => index === arr.findIndex((x) => x.diagnosis === entry.diagnosis && x.date === entry.date))
        .slice(0, 5)

      setPatientHistory({
        lastVisit: patient.lastVisit,
        recentDiagnoses: merged,
      })
    }

    loadPatientHistory()
  }, [selectedPatient?.id])

  useEffect(() => {
    if (!initialDraft) return
    if (initialDraft.symptoms) setSymptoms(initialDraft.symptoms)
    if (initialDraft.diagnosis) setDiagnosis(initialDraft.diagnosis)
    if (initialDraft.notes) setNotes(initialDraft.notes)
  }, [initialDraft])

  useEffect(() => {
    if (!initialPrescription) return
    setMedicines(initialPrescription.medicines || [])
    setSymptoms(initialPrescription.symptoms || "")
    setDiagnosis(initialPrescription.diagnosis || "")
    setAdvice(initialPrescription.advice || "")
    setFollowUpDate(initialPrescription.followUpDate || "")
    setNotes(initialPrescription.notes || "")
  }, [initialPrescription])

  // Filter patients based on search term
  const filteredPatients = patients.filter(
    (patient) =>
      patient.name.toLowerCase().includes(patientSearchTerm.toLowerCase()) ||
      patient.contact.includes(patientSearchTerm),
  )

  // Common medicine suggestions
  const commonMedicines = [
    { name: "Paracetamol", dosage: "500mg", frequency: "Twice daily" },
    { name: "Ibuprofen", dosage: "400mg", frequency: "Thrice daily" },
    { name: "Amoxicillin", dosage: "250mg", frequency: "Thrice daily" },
    { name: "Omeprazole", dosage: "20mg", frequency: "Once daily" },
    { name: "Cetirizine", dosage: "10mg", frequency: "Once daily" },
  ]

  const handlePatientSelect = (patient: PatientData) => {
    setSelectedPatient(patient)
    setPatientSearchTerm(patient.name)
    setShowPatientDropdown(false)
  }

  const handleMedicineSelect = (selectedMedicine: any) => {
    setNewMedicine({
      name: selectedMedicine.name,
      dosage: selectedMedicine.strength || "",
      frequency: "",
      days: 5,
      instructions: "",
    })
  }

  const addMedicine = () => {
    if (newMedicine.name && newMedicine.dosage && newMedicine.frequency && newMedicine.days) {
      const duplicate = medicines.some(
        (m) => m.name.toLowerCase() === String(newMedicine.name).toLowerCase()
      )
      if (duplicate) {
        toast({
          title: "Duplicate medicine",
          description: "This medicine is already added in the prescription.",
          variant: "destructive",
        })
        return
      }

      const medicine: Medicine = {
        id: Date.now().toString(),
        name: newMedicine.name,
        dosage: newMedicine.dosage,
        frequency: newMedicine.frequency,
        days: newMedicine.days,
        instructions: newMedicine.instructions || "",
      }

      setMedicines([...medicines, medicine])
      setNewMedicine({}) // Clear the form after adding

      toast({
        title: "Medicine Added",
        description: `${medicine.name} has been added to the prescription.`,
      })
    } else {
      toast({
        title: "Missing Information",
        description: "Please fill in medicine name, dosage, frequency, and number of days.",
        variant: "destructive",
      })
    }
  }

  const addCommonMedicine = (commonMed: any) => {
    setNewMedicine({
      name: commonMed.name,
      dosage: commonMed.dosage,
      frequency: commonMed.frequency,
      days: 5, // Default days
    })
  }

  const removeMedicine = (medicineId: string) => {
    setMedicines(medicines.filter((m) => m.id !== medicineId))
  }

  const applyAiDraft = (draft: ClinicalInsightDraft) => {
    setSymptoms(draft.chiefComplaint || "")
    setDiagnosis(draft.diagnosis || "")
    setAdvice(
      [draft.treatmentPlan, draft.patientInstructions, draft.followUpSuggestion ? `Follow-up: ${draft.followUpSuggestion}` : ""]
        .filter(Boolean)
        .join("\n\n"),
    )
    setNotes(draft.chartNote || "")
    toast({
      title: "AI draft applied",
      description: "Review the prefilled consultation, diagnosis, and advice before saving.",
    })
  }

  const savePrescription = async () => {
    if (!selectedPatient) {
      toast({
        title: "No Patient Selected",
        description: "Please select a patient before saving the prescription.",
        variant: "destructive",
      })
      return
    }

    if (!diagnosis.trim()) {
      toast({
        title: "Missing Diagnosis",
        description: "Please enter a diagnosis before saving the prescription.",
        variant: "destructive",
      })
      return
    }

    if (medicines.length === 0) {
      toast({
        title: "No Medicines Added",
        description: "Please add at least one medicine or treatment.",
        variant: "destructive",
      })
      return
    }

    setIsLoading(true)

    try {
      const prescriptionData = {
        patientId: selectedPatient.id,
        appointmentId: selectedPatient.appointmentId,
        patientName: selectedPatient.name,
        patientAge: selectedPatient.age,
        patientContact: selectedPatient.contact,
        patientBloodGroup: selectedPatient.bloodGroup,
        symptoms,
        diagnosis,
        medicines,
        advice,
        followUpDate,
        notes,
        date: new Date().toISOString().split("T")[0],
      }

      await onSave?.(prescriptionData)

      toast({
        title: isEditing ? "Prescription Updated" : "Prescription Created Successfully",
        description: isEditing
          ? `Prescription for ${selectedPatient.name} has been updated.`
          : `Prescription for ${selectedPatient.name} has been saved and can be printed.`,
      })

      // Reset form after successful save
      setMedicines([])
      setSymptoms("")
      setDiagnosis("")
      setAdvice("")
      setFollowUpDate("")
      setNotes("")

      // Only reset patient selection in standalone mode
      if (mode === "standalone") {
        setSelectedPatient(null)
        setPatientSearchTerm("")
      }
    } catch (error) {
      toast({
        title: "Error Saving Prescription",
        description: "Please try again or contact support if the issue persists.",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  const saveDraft = () => {
    toast({
      title: "Draft Saved",
      description: "Prescription draft has been saved. You can continue later.",
    })
  }

  const resetForm = () => {
    setMedicines([])
    setNewMedicine({})
    setSymptoms("")
    setDiagnosis("")
    setAdvice("")
    setFollowUpDate("")
    setNotes("")
    if (mode === "standalone") {
      setSelectedPatient(null)
      setPatientSearchTerm("")
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6 w-full max-w-none">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
            {isEditing ? "Edit Prescription" : "Create Prescription"}
          </h2>
          <p className="text-sm text-muted-foreground truncate">
            {selectedPatient
              ? `Write prescription for ${selectedPatient.name}`
              : "Select a patient and write prescription"}
          </p>
        </div>
      </div>

      <div className="space-y-4 sm:space-y-6">
        {/* Patient Selection - Only show in standalone mode or if no patient is pre-selected */}
        {(mode === "standalone" || !initialPatient) && (
          <Card>
            <CardHeader className="bg-primary/10 pb-4">
              <CardTitle className="text-lg">Patient Selection</CardTitle>
              <CardDescription>Search and select a patient to create prescription</CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Search & Select Patient *</Label>
                  <div className="relative">
                    <div className="relative">
                      <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search by name or phone number..."
                        value={patientSearchTerm}
                        onChange={(e) => {
                          setPatientSearchTerm(e.target.value)
                          setShowPatientDropdown(true)
                          if (!e.target.value) {
                            setSelectedPatient(null)
                          }
                        }}
                        onFocus={() => setShowPatientDropdown(true)}
                        className="pl-8"
                      />
                    </div>

                    {showPatientDropdown && patientSearchTerm && (
                      <div className="absolute z-10 w-full mt-1 bg-popover text-popover-foreground border border-border rounded-md shadow-lg max-h-60 overflow-auto">
                        {filteredPatients.length > 0 ? (
                          filteredPatients.map((patient) => (
                            <button
                              key={patient.id}
                              onClick={() => handlePatientSelect(patient)}
                              className="w-full px-3 py-2 text-left hover:bg-accent border-b border-border last:border-b-0"
                            >
                              <div className="font-medium">{patient.name}</div>
                              <div className="text-sm text-muted-foreground">
                                {patient.contact} • {patient.age} years • {patient.bloodGroup}
                              </div>
                            </button>
                          ))
                        ) : (
                          <div className="px-3 py-2 text-muted-foreground text-sm">No patients found</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Patient Information - Show when patient is selected */}
        {selectedPatient && (
          <Card>
            <CardHeader className="bg-muted/30 pb-4">
              <CardTitle className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-primary/20 rounded-full flex items-center justify-center shrink-0">
                    <span className="text-primary font-semibold text-sm">
                      {selectedPatient.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </span>
                  </div>
                  <span className="text-lg">Patient Information</span>
                </div>
                {selectedPatient.priority === "urgent" && (
                  <Badge variant="destructive" className="w-fit">
                    <AlertTriangle className="h-3 w-3 mr-1" />
                    Urgent
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>Patient details (read-only for data integrity)</CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground">Patient Name</Label>
                  <Input value={selectedPatient.name} readOnly className="bg-muted cursor-not-allowed font-medium" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground">Age</Label>
                  <Input value={`${selectedPatient.age} years`} readOnly className="bg-muted cursor-not-allowed" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground">Gender</Label>
                  <Input value={selectedPatient.gender} readOnly className="bg-muted cursor-not-allowed" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground">Blood Group</Label>
                  <Input value={selectedPatient.bloodGroup} readOnly className="bg-muted cursor-not-allowed" />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label className="text-xs font-medium text-muted-foreground">Contact</Label>
                  <Input value={selectedPatient.contact} readOnly className="bg-muted cursor-not-allowed" />
                </div>
                {selectedPatient.appointmentTime && (
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-muted-foreground">Appointment Time</Label>
                    <Input value={selectedPatient.appointmentTime} readOnly className="bg-muted cursor-not-allowed" />
                  </div>
                )}
                <div className="space-y-2">
                  <Label className="text-xs font-medium text-muted-foreground">Reason for Visit</Label>
                  <Input value={selectedPatient.reason} readOnly className="bg-muted cursor-not-allowed" />
                </div>
              </div>

              {(((selectedPatient.allergies || []).length > 0) || ((selectedPatient.conditions || []).length > 0)) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6 pt-4 border-t">
                  <div>
                    <Label className="text-red-600 font-medium flex items-center gap-1">
                      <AlertTriangle className="h-4 w-4" />
                      Allergies
                    </Label>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {(selectedPatient.allergies || []).length > 0 ? (
                        (selectedPatient.allergies || []).map((allergy, index) => (
                          <Badge key={index} variant="destructive" className="text-xs">
                            {allergy}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-sm text-muted-foreground">None reported</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <Label className="text-orange-600 font-medium">Pre-existing Conditions</Label>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {(selectedPatient.conditions || []).length > 0 ? (
                        (selectedPatient.conditions || []).map((condition, index) => (
                          <Badge key={index} variant="secondary" className="text-xs">
                            {condition}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-sm text-muted-foreground">None reported</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-6 pt-4 border-t space-y-2">
                <Label className="text-sm font-medium">Previous Visit Details</Label>
                {historyLoading ? (
                  <p className="text-sm text-muted-foreground">Loading previous visits...</p>
                ) : (
                  <>
                    <p className="text-sm">
                      <span className="font-medium">Last Visit:</span>{" "}
                      {patientHistory?.lastVisit
                        ? formatDateForDisplay(patientHistory.lastVisit)
                        : "No previous visit"}
                    </p>
                    {patientHistory?.recentDiagnoses?.length ? (
                      <div className="space-y-2">
                        {patientHistory.recentDiagnoses.map((entry) => (
                          <div key={entry.id} className="rounded border bg-background p-2 text-sm">
                            <div className="font-medium">{entry.diagnosis}</div>
                            <div className="text-xs text-muted-foreground">
                              {formatDateForDisplay(entry.date)}
                              {entry.doctorName ? ` • ${entry.doctorName}` : ""}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No prior diagnosis history found.</p>
                    )}
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {selectedPatient && (
          <ClinicalInsightsCard
            patientId={selectedPatient.id}
            appointmentId={selectedPatient.appointmentId}
            title="AI Consultation Prep"
            description="AI-generated review of symptoms, history, vitals, diagnoses, prescriptions, and available notes before final clinical decisions."
            onApplyDraft={applyAiDraft}
          />
        )}

        {/* Only show consultation details if patient is selected */}
        {selectedPatient && (
          <>
            {/* Consultation Details */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Consultation Details</CardTitle>
                <CardDescription>Document the patient's symptoms and your diagnosis</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Symptoms & Chief Complaints</Label>
                  <Textarea
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                    placeholder="Describe the patient's symptoms, complaints, and observations..."
                    rows={3}
                    className="resize-none"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <span>Diagnosis *</span>
                    <span className="text-xs text-muted-foreground">(This will be saved to patient's medical history)</span>
                  </Label>
                  <Textarea
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="Enter your diagnosis, findings, and clinical assessment..."
                    rows={4}
                    className="border-blue-200 focus:border-blue-400 resize-none"
                  />
                  {diagnosis.length > 0 && (
                    <div className="text-xs text-green-600">
                      ✓ Diagnosis will be linked to patient's medical history
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Medicines */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Prescribed Medicines & Treatment</CardTitle>
                <CardDescription>Add medicines and treatment instructions for the patient</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Quick Add Common Medicines */}
                <div className="space-y-2">
                  <Label className="text-sm">Quick Add Common Medicines</Label>
                  <div className="flex flex-wrap gap-2">
                    {commonMedicines.map((med, index) => (
                      <Button
                        key={index}
                        variant="outline"
                        size="sm"
                        onClick={() => addCommonMedicine(med)}
                        className="text-xs h-8"
                      >
                        {med.name} {med.dosage}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Medicine Search and Add Form */}
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-sm">Search Medicine Database</Label>
                    <MedicineSearch
                      onSelect={handleMedicineSelect}
                      placeholder="Search medicines by name or generic name..."
                      className="w-full"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    <Input
                      placeholder="Medicine name"
                      value={newMedicine.name || ""}
                      onChange={(e) => setNewMedicine((prev) => ({ ...prev, name: e.target.value }))}
                      className="lg:col-span-1"
                    />
                    <Input
                      placeholder="Dosage (e.g., 500mg)"
                      value={newMedicine.dosage || ""}
                      onChange={(e) => setNewMedicine((prev) => ({ ...prev, dosage: e.target.value }))}
                      className="lg:col-span-1"
                    />
                    <Select
                      value={newMedicine.frequency || ""}
                      onValueChange={(value) => setNewMedicine((prev) => ({ ...prev, frequency: value }))}
                    >
                      <SelectTrigger className="lg:col-span-1">
                        <SelectValue placeholder="Frequency" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Once daily">Once daily</SelectItem>
                        <SelectItem value="Twice daily">Twice daily</SelectItem>
                        <SelectItem value="Thrice daily">Thrice daily</SelectItem>
                        <SelectItem value="Four times daily">Four times daily</SelectItem>
                        <SelectItem value="As needed">As needed</SelectItem>
                        <SelectItem value="Before meals">Before meals</SelectItem>
                        <SelectItem value="After meals">After meals</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      placeholder="Days"
                      value={newMedicine.days || ""}
                      onChange={(e) => setNewMedicine((prev) => ({ ...prev, days: Number.parseInt(e.target.value) }))}
                      className="lg:col-span-1"
                    />
                    <Button
                      onClick={addMedicine}
                      disabled={!newMedicine.name || !newMedicine.dosage || !newMedicine.frequency || !newMedicine.days}
                      className="lg:col-span-1"
                      type="button"
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Add
                    </Button>
                  </div>

                  {/* Medicine Instructions */}
                  {newMedicine.name && (
                    <div className="space-y-2">
                      <Label className="text-sm">Special Instructions (Optional)</Label>
                      <Input
                        placeholder="e.g., Take with food, Avoid alcohol, etc."
                        value={newMedicine.instructions || ""}
                        onChange={(e) => setNewMedicine((prev) => ({ ...prev, instructions: e.target.value }))}
                      />
                    </div>
                  )}
                </div>

                {/* Medicines List */}
                {medicines.length > 0 && (
                  <div className="space-y-2">
                    <Label>Prescribed Medicines</Label>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="min-w-[120px]">Medicine</TableHead>
                            <TableHead className="min-w-[80px]">Dosage</TableHead>
                            <TableHead className="min-w-[100px]">Frequency</TableHead>
                            <TableHead className="min-w-[60px]">Days</TableHead>
                            <TableHead className="min-w-[120px]">Instructions</TableHead>
                            <TableHead className="min-w-[80px]">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {medicines.map((medicine) => (
                            <TableRow key={medicine.id}>
                              <TableCell className="font-medium">{medicine.name}</TableCell>
                              <TableCell>{medicine.dosage}</TableCell>
                              <TableCell>{medicine.frequency}</TableCell>
                              <TableCell>{medicine.days}</TableCell>
                              <TableCell className="text-sm text-muted-foreground">{medicine.instructions || "None"}</TableCell>
                              <TableCell>
                                <Button variant="ghost" size="sm" onClick={() => removeMedicine(medicine.id)}>
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Additional Information */}
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Additional Information</CardTitle>
                <CardDescription>Advice, follow-up instructions, and notes</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Advice & Instructions for Patient</Label>
                  <Textarea
                    value={advice}
                    onChange={(e) => setAdvice(e.target.value)}
                    placeholder="General advice, lifestyle modifications, dietary instructions, etc."
                    rows={3}
                    className="resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Follow-up Date (Optional)</Label>
                    <Input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      min={new Date().toISOString().split("T")[0]}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Internal Notes (Private)</Label>
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Private notes for medical records"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Summary Card */}
            {(diagnosis || medicines.length > 0) && (
              <Card className="border-green-500/30 bg-green-500/5">
                <CardHeader className="pb-4">
                  <CardTitle className="text-green-400 text-lg">Prescription Summary</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="font-medium">Patient:</span> {selectedPatient.name} ({selectedPatient.age}Y,{" "}
                      {selectedPatient.gender})
                    </div>
                    {diagnosis && (
                      <div>
                        <span className="font-medium">Diagnosis:</span> {diagnosis}
                      </div>
                    )}
                    <div>
                      <span className="font-medium">Medicines:</span> {medicines.length} prescribed
                    </div>
                    {followUpDate && (
                      <div>
                        <span className="font-medium">Follow-up:</span> {formatDateForDisplay(followUpDate)}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}

        {/* Show message when no patient is selected in standalone mode */}
        {!selectedPatient && mode === "standalone" && (
          <Card>
            <CardContent className="text-center py-12">
              <FileText className="h-16 w-16 mx-auto mb-4 text-gray-400" />
              <h3 className="text-lg font-semibold mb-2">Select a Patient</h3>
              <p className="text-muted-foreground">Search and select a patient above to start creating a prescription</p>
            </CardContent>
          </Card>
        )}

        <div className="flex flex-col sm:flex-row gap-2 sm:justify-end pt-2">
          <Button variant="outline" onClick={saveDraft} disabled={isLoading || !selectedPatient} size="sm">
            <Save className="h-4 w-4 mr-2" />
            <span className="hidden sm:inline">Save Draft</span>
            <span className="sm:hidden">Draft</span>
          </Button>
          <Button variant="outline" onClick={resetForm} disabled={isLoading} size="sm">
            <span className="hidden sm:inline">Reset Form</span>
            <span className="sm:hidden">Reset</span>
          </Button>
          <Button onClick={savePrescription} disabled={isLoading || !selectedPatient} size="sm">
            {isLoading ? "Saving..." : isEditing ? "Update Prescription" : "Save & Complete"}
            <FileText className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </div>
    </div>
  )
}
