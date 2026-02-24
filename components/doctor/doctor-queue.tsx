"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Clock, User, AlertCircle, Loader2 } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { formatDistanceToNow } from "date-fns"
import { api } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"

interface QueuePatient {
  id: string
  doctorId: string
  patientName: string
  patientId: string
  appointmentId: string
  reason: string
  priority: "Normal" | "Urgent"
  checkInTime: Date
  status: "Scheduled" | "Arrived" | "InQueue" | "InProgress" | "OnHold" | "NoShow" | "Completed" | "Cancelled"
  doctorName?: string
}

interface DoctorOption {
  id: string
  name: string
}

interface DoctorQueueProps {
  doctorId: string
  userRole: "admin" | "receptionist" | "doctor"
}

export function DoctorQueue({ doctorId, userRole }: DoctorQueueProps) {
  const { toast } = useToast()
  const [queue, setQueue] = useState<QueuePatient[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split("T")[0])
  const [selectedDoctorId, setSelectedDoctorId] = useState("all")
  const [doctors, setDoctors] = useState<DoctorOption[]>([])
  const doctorNameById = new Map(doctors.map((d) => [d.id, d.name]))

  const fetchQueue = async (silent = false) => {
    try {
      if (!silent) setLoading(true)
      if (silent) setRefreshing(true)

      const response = await api.appointments.getAll({
        view: userRole === "doctor" ? "queue" : undefined,
        date: selectedDate,
        doctorId: userRole === "doctor" ? doctorId : selectedDoctorId === "all" ? undefined : selectedDoctorId,
        limit: 100,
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
          reason: apt.reason || "Consultation",
          priority: apt.priority || "Normal",
          checkInTime: new Date(apt.checkInTime || apt.date),
          status: apt.status,
          doctorName: apt.doctor?.name || doctorNameById.get(apt.doctorId) || "Unknown",
        }))
      setQueue(queueData)
    } catch (error) {
      console.error("Error fetching queue:", error)
      setQueue([])
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    if (userRole === "doctor") return
    const loadDoctors = async () => {
      const response = await api.doctors.getAll()
      if (response.error || !response.data) {
        setDoctors([])
        return
      }
      const list = Array.isArray(response.data) ? response.data : []
      setDoctors(list.map((d: any) => ({ id: d.id, name: d.name })))
    }
    loadDoctors()
  }, [userRole])

  useEffect(() => {
    fetchQueue()
    const interval = setInterval(() => fetchQueue(true), 30000)
    return () => clearInterval(interval)
  }, [doctorId, userRole, selectedDate, selectedDoctorId])

  useEffect(() => {
    const source = new EventSource("/api/realtime/appointments")
    source.onmessage = () => {
      fetchQueue(true)
    }
    source.onerror = () => {
      source.close()
    }
    return () => source.close()
  }, [doctorId, userRole, selectedDate, selectedDoctorId])

  const updateStatus = async (
    appointmentId: string,
    status: "InQueue" | "InProgress",
    expectedCurrentStatus: QueuePatient["status"],
  ) => {
    setUpdatingId(appointmentId)
    const response = await api.appointments.updateStatus(appointmentId, status, expectedCurrentStatus)
    setUpdatingId(null)
    if (!response.error) {
      fetchQueue(true)
    } else {
      toast({
        title: "Status update blocked",
        description: response.error,
        variant: "destructive",
      })
    }
  }

  const getPriorityColor = (priority: string) => {
    return priority === "Urgent" ? "destructive" : "secondary"
  }

  const getWaitTime = (checkInTime: Date) => {
    return formatDistanceToNow(new Date(checkInTime), { addSuffix: false })
  }

  const selectedDoctorQueue =
    userRole === "doctor" || selectedDoctorId === "all"
      ? queue
      : queue.filter((q) => q.doctorId === selectedDoctorId)
  const waitingCount = selectedDoctorQueue.filter((item) => item.status === "Arrived" || item.status === "InQueue" || item.status === "OnHold").length
  const activeInProgress = selectedDoctorQueue.filter((q) => q.status === "InProgress").length
  const waitingForSend = selectedDoctorQueue.filter((q) => q.status === "InQueue").length
  const displayedQueue = [...selectedDoctorQueue].sort((a, b) => a.checkInTime.getTime() - b.checkInTime.getTime())
  const visibleDoctorIds =
    userRole === "doctor"
      ? [doctorId]
      : selectedDoctorId === "all"
        ? doctors.map((d) => d.id)
        : [selectedDoctorId]

  const doctorBoards = visibleDoctorIds
    .map((id) => {
      const items = queue.filter((q) => q.doctorId === id)
      const current = items.find((q) => q.status === "InProgress") || null
      const next = items
        .filter((q) => q.status === "InQueue" || q.status === "Arrived" || q.status === "OnHold" || q.status === "Scheduled")
        .sort((a, b) => a.checkInTime.getTime() - b.checkInTime.getTime())[0] || null
      return {
        doctorId: id,
        doctorName: doctorNameById.get(id) || "Unknown Doctor",
        current,
        next,
        waiting: items.filter((q) => q.status === "InQueue" || q.status === "Arrived" || q.status === "OnHold").length,
      }
    })
    .filter((b) => b.doctorId !== "all")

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
      <Card className="border-primary/25">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{userRole === "doctor" ? "Doctor Flow (Simple)" : "Reception Flow (Simple)"}</CardTitle>
          <CardDescription>
            {userRole === "doctor"
              ? "Step 1: See waiting patient. Step 2: Start consultation. Step 3: Complete diagnosis."
              : "Step 1: Mark patient arrived. Step 2: Add patient to queue. Step 3: Doctor starts consultation."}
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Patient Queue</h1>
          <p className="text-muted-foreground">
            {waitingCount} {waitingCount === 1 ? "patient" : "patients"} waiting
          </p>
        </div>
        <div className="flex items-end gap-2">
          {userRole !== "doctor" && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">Date</Label>
                <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
              </div>
              <div className="space-y-1 min-w-[220px]">
                <Label className="text-xs">Doctor</Label>
                <Select value={selectedDoctorId} onValueChange={setSelectedDoctorId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All doctors</SelectItem>
                    {doctors.map((doctor) => (
                      <SelectItem key={doctor.id} value={doctor.id}>
                        {doctor.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          <Button onClick={() => fetchQueue(true)} variant="outline" disabled={refreshing}>
            {refreshing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Clock className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        </div>
      </div>

      {userRole !== "doctor" && (
        <Card className={activeInProgress > 0 ? "border-amber-500/40" : "border-green-500/40"}>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{activeInProgress > 0 ? "Doctor Busy" : "Doctor Available"}</CardTitle>
            <CardDescription>
              {activeInProgress > 0
                ? "Current diagnosis is in progress. Wait before sending next patient."
                : waitingForSend > 0
                  ? "Diagnosis completed. You can send next patient to doctor."
                  : "No patient waiting to send right now."}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {userRole !== "doctor" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {doctorBoards.map((board) => (
            <Card key={board.doctorId}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{board.doctorName}</CardTitle>
                <CardDescription>
                  {board.current ? "With patient now" : "No active consultation"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div>
                  <span className="text-muted-foreground">Current:</span>{" "}
                  <span className="font-medium">{board.current?.patientName || "-"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Next:</span>{" "}
                  <span className="font-medium">{board.next?.patientName || "-"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Waiting:</span>{" "}
                  <span className="font-medium">{board.waiting}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {displayedQueue.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-lg font-medium">No patients in queue</p>
            <p className="text-sm text-muted-foreground">
              {selectedDoctorId === "all"
                ? "Patients will appear here when reception checks them in"
                : "No queue entries for this doctor on selected date"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {displayedQueue.map((patient, index) => (
            <Card key={patient.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2">
                      <span className="flex items-center justify-center w-8 h-8 rounded-full bg-primary text-primary-foreground text-sm font-bold">
                        {index + 1}
                      </span>
                      {patient.patientName}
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
                <div className="flex gap-2">
                  <Button onClick={() => { window.location.href = `/patients/${patient.patientId}` }} variant="outline">
                    View Patient
                  </Button>
                  {userRole !== "doctor" && (patient.status === "Scheduled" || patient.status === "Arrived") && (
                    <Button
                      onClick={() => updateStatus(patient.appointmentId, "InQueue", patient.status)}
                      disabled={updatingId === patient.appointmentId}
                    >
                      {updatingId === patient.appointmentId ? "Updating..." : "Step 1: Add to Queue"}
                    </Button>
                  )}
                  {userRole !== "doctor" && patient.status === "InQueue" && (
                    <Badge variant="secondary">Waiting for doctor</Badge>
                  )}
                  {userRole === "doctor" && (patient.status === "InQueue" || patient.status === "Arrived" || patient.status === "OnHold") && (
                    <Button
                      onClick={() => updateStatus(patient.appointmentId, "InProgress", patient.status)}
                      disabled={updatingId === patient.appointmentId}
                    >
                      {updatingId === patient.appointmentId ? "Updating..." : "Step 2: Start Consultation"}
                    </Button>
                  )}
                  {patient.status === "InProgress" && (
                    <Badge variant="default">With Doctor</Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
