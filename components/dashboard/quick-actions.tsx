"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Plus, X, Calendar, Users, CreditCard } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useToast } from "@/hooks/use-toast"

// Mock data
const mockDoctors = [
  { id: "1", name: "Dr. Smith", specialization: "General Medicine" },
  { id: "2", name: "Dr. Brown", specialization: "Cardiology" },
  { id: "3", name: "Dr. Davis", specialization: "Pediatrics" },
]

const mockPatients = [
  { id: "1", name: "John Doe", contact: "+91 9876543210", age: 35 },
  { id: "2", name: "Sarah Johnson", contact: "+91 9876543211", age: 28 },
  { id: "3", name: "Mike Wilson", contact: "+91 9876543212", age: 42 },
  { id: "4", name: "Emma Davis", contact: "+91 9876543213", age: 31 },
  { id: "5", name: "Robert Brown", contact: "+91 9876543214", age: 55 },
  { id: "6", name: "Lisa Anderson", contact: "+91 9876543215", age: 29 },
]

const mockServices = [
  { id: "1", name: "General Consultation", rate: 500 },
  { id: "2", name: "Specialist Consultation", rate: 800 },
  { id: "3", name: "Blood Test", rate: 300 },
  { id: "4", name: "X-Ray", rate: 400 },
  { id: "5", name: "ECG", rate: 200 },
  { id: "6", name: "Ultrasound", rate: 600 },
]

const timeSlots = [
  "09:00 AM",
  "09:30 AM",
  "10:00 AM",
  "10:30 AM",
  "11:00 AM",
  "11:30 AM",
  "02:00 PM",
  "02:30 PM",
  "03:00 PM",
  "03:30 PM",
  "04:00 PM",
  "04:30 PM",
]

interface QuickActionsProps {
  userRole: "admin" | "receptionist" | "doctor"
}

export function QuickActions({ userRole }: QuickActionsProps) {
  const { toast } = useToast()

  // Schedule Appointment Component
  const ScheduleAppointmentDialog = () => {
    const [selectedPatient, setSelectedPatient] = useState("")
    const [selectedDoctor, setSelectedDoctor] = useState("")
    const [appointmentDate, setAppointmentDate] = useState("")
    const [appointmentTime, setAppointmentTime] = useState("")
    const [reason, setReason] = useState("")
    const [priority, setPriority] = useState("normal")
    const [isOpen, setIsOpen] = useState(false)

    const patientOptions = mockPatients.map((patient) => ({
      value: patient.id,
      label: patient.name,
      subtitle: `${patient.contact} • ${patient.age} years`,
    }))

    const handleSchedule = () => {
      if (!selectedPatient || !selectedDoctor || !appointmentDate || !appointmentTime || !reason) {
        toast({
          title: "Missing Information",
          description: "Please fill in all required fields.",
          variant: "destructive",
        })
        return
      }

      const patient = mockPatients.find((p) => p.id === selectedPatient)
      const doctor = mockDoctors.find((d) => d.id === selectedDoctor)

      toast({
        title: "Appointment Scheduled",
        description: `Appointment scheduled for ${patient?.name} with ${doctor?.name} on ${new Date(appointmentDate).toLocaleDateString()} at ${appointmentTime}`,
      })

      // Reset form
      setSelectedPatient("")
      setSelectedDoctor("")
      setAppointmentDate("")
      setAppointmentTime("")
      setReason("")
      setPriority("normal")
      setIsOpen(false)
    }

    return (
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="w-full justify-start bg-transparent">
            <Calendar className="h-4 w-4 mr-2" />
            Schedule New Appointment
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Schedule New Appointment</DialogTitle>
            <DialogDescription>Book an appointment for a patient</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Patient *</Label>
              <SearchableSelect
                options={patientOptions}
                value={selectedPatient}
                onValueChange={setSelectedPatient}
                placeholder="Search and select patient..."
                searchPlaceholder="Search by name or phone..."
                emptyText="No patients found."
              />
            </div>

            <div className="space-y-2">
              <Label>Doctor *</Label>
              <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
                <SelectTrigger>
                  <SelectValue placeholder="Select doctor" />
                </SelectTrigger>
                <SelectContent>
                  {mockDoctors.map((doctor) => (
                    <SelectItem key={doctor.id} value={doctor.id}>
                      {doctor.name} - {doctor.specialization}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Date *</Label>
                <Input
                  type="date"
                  value={appointmentDate}
                  onChange={(e) => setAppointmentDate(e.target.value)}
                  min={new Date().toISOString().split("T")[0]}
                />
              </div>
              <div className="space-y-2">
                <Label>Time *</Label>
                <Select value={appointmentTime} onValueChange={setAppointmentTime}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select time" />
                  </SelectTrigger>
                  <SelectContent>
                    {timeSlots.map((time) => (
                      <SelectItem key={time} value={time}>
                        {time}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="urgent">Urgent</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="routine">Routine</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Reason for Visit *</Label>
              <Textarea
                placeholder="Enter reason for appointment"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
              />
            </div>

            {selectedPatient && appointmentDate && appointmentTime && (
              <div className="p-3 bg-primary/10 rounded-lg border border-primary/20">
                <h4 className="font-medium text-foreground mb-2">Appointment Summary</h4>
                <div className="text-sm text-muted-foreground space-y-1">
                  <div>Patient: {mockPatients.find((p) => p.id === selectedPatient)?.name}</div>
                  <div>Doctor: {mockDoctors.find((d) => d.id === selectedDoctor)?.name}</div>
                  <div>Date: {new Date(appointmentDate).toLocaleDateString()}</div>
                  <div>Time: {appointmentTime}</div>
                  <div>
                    Priority: <Badge variant={priority === "urgent" ? "destructive" : "default"}>{priority}</Badge>
                  </div>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-4">
              <Button onClick={handleSchedule} className="flex-1">
                Schedule Appointment
              </Button>
              <Button variant="outline" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  // Add Patient Component
  const AddPatientDialog = () => {
    const [isOpen, setIsOpen] = useState(false)
    const [allergies, setAllergies] = useState<string[]>([])
    const [conditions, setConditions] = useState<string[]>([])
    const [newAllergy, setNewAllergy] = useState("")
    const [newCondition, setNewCondition] = useState("")
    const [formData, setFormData] = useState({
      name: "",
      age: "",
      gender: "",
      bloodGroup: "",
      contact: "",
      email: "",
      address: "",
      notes: "",
    })

    const addAllergy = () => {
      if (newAllergy.trim() && !allergies.includes(newAllergy.trim())) {
        setAllergies([...allergies, newAllergy.trim()])
        setNewAllergy("")
      }
    }

    const removeAllergy = (allergy: string) => {
      setAllergies(allergies.filter((a) => a !== allergy))
    }

    const addCondition = () => {
      if (newCondition.trim() && !conditions.includes(newCondition.trim())) {
        setConditions([...conditions, newCondition.trim()])
        setNewCondition("")
      }
    }

    const removeCondition = (condition: string) => {
      setConditions(conditions.filter((c) => c !== condition))
    }

    const handleSubmit = () => {
      if (!formData.name || !formData.age || !formData.gender || !formData.contact || !formData.address) {
        toast({
          title: "Missing Information",
          description: "Please fill in all required fields.",
          variant: "destructive",
        })
        return
      }

      toast({
        title: "Patient Added Successfully",
        description: `${formData.name} has been registered in the system.`,
      })

      // Reset form
      setFormData({
        name: "",
        age: "",
        gender: "",
        bloodGroup: "",
        contact: "",
        email: "",
        address: "",
        notes: "",
      })
      setAllergies([])
      setConditions([])
      setIsOpen(false)
    }

    return (
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="w-full justify-start bg-transparent">
            <Users className="h-4 w-4 mr-2" />
            Add New Patient
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add New Patient</DialogTitle>
            <DialogDescription>Register a new patient in the system</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name *</Label>
                <Input
                  placeholder="Enter patient's full name"
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Age *</Label>
                <Input
                  type="number"
                  placeholder="Enter age"
                  value={formData.age}
                  onChange={(e) => setFormData((prev) => ({ ...prev, age: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Gender *</Label>
                <Select
                  value={formData.gender}
                  onValueChange={(value) => setFormData((prev) => ({ ...prev, gender: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select gender" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">Male</SelectItem>
                    <SelectItem value="female">Female</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Blood Group</Label>
                <Select
                  value={formData.bloodGroup}
                  onValueChange={(value) => setFormData((prev) => ({ ...prev, bloodGroup: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select blood group" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="A+">A+</SelectItem>
                    <SelectItem value="A-">A-</SelectItem>
                    <SelectItem value="B+">B+</SelectItem>
                    <SelectItem value="B-">B-</SelectItem>
                    <SelectItem value="AB+">AB+</SelectItem>
                    <SelectItem value="AB-">AB-</SelectItem>
                    <SelectItem value="O+">O+</SelectItem>
                    <SelectItem value="O-">O-</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Contact Number *</Label>
                <Input
                  placeholder="+91 9876543210"
                  value={formData.contact}
                  onChange={(e) => setFormData((prev) => ({ ...prev, contact: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Email (Optional)</Label>
                <Input
                  type="email"
                  placeholder="patient@email.com"
                  value={formData.email}
                  onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Address *</Label>
              <Textarea
                placeholder="Enter complete address"
                value={formData.address}
                onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
                rows={2}
              />
            </div>

            <div className="space-y-4">
              <div>
                <Label>Allergies</Label>
                <div className="flex gap-2 mt-2">
                  <Input
                    placeholder="Add allergy"
                    value={newAllergy}
                    onChange={(e) => setNewAllergy(e.target.value)}
                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), addAllergy())}
                  />
                  <Button type="button" onClick={addAllergy} size="sm">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {allergies.map((allergy, index) => (
                    <Badge key={index} variant="destructive" className="text-xs">
                      {allergy}
                      <button
                        type="button"
                        onClick={() => removeAllergy(allergy)}
                        className="ml-1 hover:bg-red-600 rounded-full"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <Label>Pre-existing Conditions</Label>
                <div className="flex gap-2 mt-2">
                  <Input
                    placeholder="Add condition"
                    value={newCondition}
                    onChange={(e) => setNewCondition(e.target.value)}
                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), addCondition())}
                  />
                  <Button type="button" onClick={addCondition} size="sm">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 mt-2">
                  {conditions.map((condition, index) => (
                    <Badge key={index} variant="secondary" className="text-xs">
                      {condition}
                      <button
                        type="button"
                        onClick={() => removeCondition(condition)}
                        className="ml-1 hover:bg-gray-400 rounded-full"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Additional Notes</Label>
              <Textarea
                placeholder="Any additional information about the patient"
                value={formData.notes}
                onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                rows={2}
              />
            </div>

            <div className="flex gap-2 pt-4">
              <Button onClick={handleSubmit} className="flex-1">
                Add Patient
              </Button>
              <Button variant="outline" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  // Process Payment Component
  const ProcessPaymentDialog = () => {
    const [isOpen, setIsOpen] = useState(false)
    const [selectedPatient, setSelectedPatient] = useState("")
    const [patientSearchTerm, setPatientSearchTerm] = useState("")
    const [showPatientDropdown, setShowPatientDropdown] = useState(false)
    const [billItems, setBillItems] = useState<any[]>([])
    const [discount, setDiscount] = useState(0)
    const [paymentMethod, setPaymentMethod] = useState("")

    const filteredPatients = mockPatients.filter(
      (patient) =>
        patient.name.toLowerCase().includes(patientSearchTerm.toLowerCase()) ||
        patient.contact.includes(patientSearchTerm),
    )

    const patientOptions = mockPatients.map((patient) => ({
      value: patient.id,
      label: patient.name,
      subtitle: `${patient.contact} • ${patient.age} years`,
    }))

    const handlePatientSelect = (patientId: string) => {
      setSelectedPatient(patientId)
      const patient = mockPatients.find((p) => p.id === patientId)
      setPatientSearchTerm(patient?.name || "")
      setShowPatientDropdown(false)
    }

    const addBillItem = (serviceId: string) => {
      const service = mockServices.find((s) => s.id === serviceId)
      if (service) {
        const item = {
          id: Date.now().toString(),
          service: service.name,
          quantity: 1,
          rate: service.rate,
          amount: service.rate,
        }
        setBillItems([...billItems, item])
      }
    }

    const removeBillItem = (itemId: string) => {
      setBillItems(billItems.filter((item) => item.id !== itemId))
    }

    const subtotal = billItems.reduce((sum, item) => sum + item.amount, 0)
    const gst = subtotal * 0.18
    const total = subtotal + gst - discount

    const handleProcessPayment = () => {
      if (!selectedPatient || billItems.length === 0 || !paymentMethod) {
        toast({
          title: "Missing Information",
          description: "Please select patient, add services, and choose payment method.",
          variant: "destructive",
        })
        return
      }

      const patient = mockPatients.find((p) => p.id === selectedPatient)
      toast({
        title: "Payment Processed",
        description: `Payment of ₹${Math.round(total)} processed for ${patient?.name} via ${paymentMethod}`,
      })

      // Reset form
      setSelectedPatient("")
      setPatientSearchTerm("")
      setBillItems([])
      setDiscount(0)
      setPaymentMethod("")
      setIsOpen(false)
    }

    return (
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" className="w-full justify-start bg-transparent">
            <CreditCard className="h-4 w-4 mr-2" />
            Process Payment
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Process Payment</DialogTitle>
            <DialogDescription>Create bill and process payment for patient</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Patient *</Label>
              <SearchableSelect
                options={patientOptions}
                value={selectedPatient}
                onValueChange={handlePatientSelect}
                placeholder="Search and select patient..."
                searchPlaceholder="Search by name or phone..."
                emptyText="No patients found."
              />
            </div>

            {selectedPatient && (
              <div className="p-3 bg-muted rounded-lg">
                <div className="text-sm">
                  <div className="font-medium">{mockPatients.find((p) => p.id === selectedPatient)?.name}</div>
                  <div className="text-muted-foreground">
                    {mockPatients.find((p) => p.id === selectedPatient)?.contact} •{" "}
                    {mockPatients.find((p) => p.id === selectedPatient)?.age} years
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Add Services</Label>
              <Select onValueChange={(value) => addBillItem(value)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select service to add" />
                </SelectTrigger>
                <SelectContent>
                  {mockServices.map((service) => (
                    <SelectItem key={service.id} value={service.id}>
                      {service.name} - ₹{service.rate}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {billItems.length > 0 && (
              <div className="space-y-2">
                <Label>Services Added</Label>
                <div className="border rounded-lg p-3 space-y-2">
                  {billItems.map((item) => (
                    <div key={item.id} className="flex justify-between items-center">
                      <div>
                        <div className="font-medium">{item.service}</div>
                        <div className="text-sm text-muted-foreground">
                          ₹{item.rate} x {item.quantity}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">₹{item.amount}</span>
                        <Button variant="ghost" size="sm" onClick={() => removeBillItem(item.id)}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Discount Amount</Label>
                <Input
                  type="number"
                  value={discount || ""}
                  onChange={(e) => setDiscount(Number.parseFloat(e.target.value) || 0)}
                  placeholder="Enter discount"
                />
              </div>
              <div className="space-y-2">
                <Label>Payment Method *</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select payment method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {billItems.length > 0 && (
              <div className="border-t pt-4">
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>₹{subtotal}</span>
                  </div>
                  {discount > 0 && (
                    <div className="flex justify-between text-green-600">
                      <span>Discount:</span>
                      <span>-₹{discount}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>GST (18%):</span>
                    <span>₹{Math.round(gst)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-lg border-t pt-2">
                    <span>Total:</span>
                    <span>₹{Math.round(total)}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-4">
              <Button onClick={handleProcessPayment} className="flex-1">
                Process Payment
              </Button>
              <Button variant="outline" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  if (userRole === "receptionist") {
    return (
      <Card className="bg-card">
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common tasks for your role</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <ScheduleAppointmentDialog />
            <AddPatientDialog />
            <ProcessPaymentDialog />
          </div>
        </CardContent>
      </Card>
    )
  }

  if (userRole === "doctor") {
    return (
      <Card className="bg-card">
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common tasks for your role</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Button variant="outline" className="w-full justify-start bg-transparent">
              <Calendar className="h-4 w-4 mr-2" />
              View Patient Queue
            </Button>
            <Button variant="outline" className="w-full justify-start bg-transparent">
              <Users className="h-4 w-4 mr-2" />
              Create Prescription
            </Button>
            <Button variant="outline" className="w-full justify-start bg-transparent">
              <CreditCard className="h-4 w-4 mr-2" />
              Review Patient History
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (userRole === "admin") {
    return (
      <Card className="bg-card">
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common tasks for your role</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Button variant="outline" className="w-full justify-start bg-transparent">
              <Calendar className="h-4 w-4 mr-2" />
              View Reports
            </Button>
            <Button variant="outline" className="w-full justify-start bg-transparent">
              <Users className="h-4 w-4 mr-2" />
              Manage Settings
            </Button>
            <Button variant="outline" className="w-full justify-start bg-transparent">
              <CreditCard className="h-4 w-4 mr-2" />
              Export Data
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return null
}
