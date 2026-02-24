"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Calendar, Clock, User } from "lucide-react"
import { useToast } from "@/hooks/use-toast"

interface NextAppointmentWidgetProps {
  patientName?: string
  patientId?: string
  onComplete?: () => void
}

const mockDoctors = [
  { id: "1", name: "Dr. Smith", specialization: "General Medicine", nextAvailable: "Today 2:30 PM" },
  { id: "2", name: "Dr. Brown", specialization: "Cardiology", nextAvailable: "Tomorrow 10:00 AM" },
  { id: "3", name: "Dr. Davis", specialization: "Pediatrics", nextAvailable: "Today 4:00 PM" },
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

export function NextAppointmentWidget({ patientName, patientId, onComplete }: NextAppointmentWidgetProps) {
  const { toast } = useToast()
  const [selectedDoctor, setSelectedDoctor] = useState("")
  const [appointmentDate, setAppointmentDate] = useState("")
  const [appointmentTime, setAppointmentTime] = useState("")
  const [reason, setReason] = useState("")

  const handleSchedule = () => {
    if (!selectedDoctor || !appointmentDate || !appointmentTime || !reason) {
      toast({
        title: "Missing Information",
        description: "Please fill in all required fields.",
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Appointment Scheduled",
      description: `Appointment scheduled for ${patientName} with ${mockDoctors.find((d) => d.id === selectedDoctor)?.name}`,
    })

    onComplete?.()
  }

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Schedule Next Appointment
        </CardTitle>
        <CardDescription>
          {patientName ? `Book appointment for ${patientName}` : "Schedule a new appointment"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Select Doctor *</Label>
            <Select value={selectedDoctor} onValueChange={setSelectedDoctor}>
              <SelectTrigger>
                <SelectValue placeholder="Choose doctor" />
              </SelectTrigger>
              <SelectContent>
                {mockDoctors.map((doctor) => (
                  <SelectItem key={doctor.id} value={doctor.id}>
                    <div className="flex flex-col">
                      <span className="font-medium">{doctor.name}</span>
                      <span className="text-xs text-muted-foreground">{doctor.specialization}</span>
                      <span className="text-xs text-green-600">Next: {doctor.nextAvailable}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Appointment Date *</Label>
            <Input
              type="date"
              value={appointmentDate}
              onChange={(e) => setAppointmentDate(e.target.value)}
              min={new Date().toISOString().split("T")[0]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Time Slot *</Label>
            <Select value={appointmentTime} onValueChange={setAppointmentTime}>
              <SelectTrigger>
                <SelectValue placeholder="Select time" />
              </SelectTrigger>
              <SelectContent>
                {timeSlots.map((time) => (
                  <SelectItem key={time} value={time}>
                    <div className="flex items-center gap-2">
                      <Clock className="h-3 w-3" />
                      {time}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Priority</Label>
            <Select defaultValue="normal">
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
        </div>

        <div className="space-y-2">
          <Label>Reason for Visit *</Label>
          <Textarea
            placeholder="Enter reason for appointment..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
          />
        </div>

        {selectedDoctor && appointmentDate && (
          <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
            <h4 className="font-medium text-blue-900 mb-2">Appointment Summary</h4>
            <div className="text-sm text-blue-800 space-y-1">
              <div className="flex items-center gap-2">
                <User className="h-3 w-3" />
                <span>{mockDoctors.find((d) => d.id === selectedDoctor)?.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="h-3 w-3" />
                <span>{new Date(appointmentDate).toLocaleDateString()}</span>
              </div>
              {appointmentTime && (
                <div className="flex items-center gap-2">
                  <Clock className="h-3 w-3" />
                  <span>{appointmentTime}</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex gap-2 pt-4">
          <Button onClick={handleSchedule} className="flex-1">
            Schedule Appointment
          </Button>
          <Button variant="outline" onClick={onComplete}>
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
