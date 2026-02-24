"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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

function startOfDay(date: Date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function isSameDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime()
}

export function DoctorHistory({ doctorId }: DoctorHistoryProps) {
  const [loading, setLoading] = useState(false)
  const [patients, setPatients] = useState<HistoryPatientEntry[]>([])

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
          <TabsList>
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
    </Card>
  )
}
