"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Download, Loader2, TrendingUp, Users, FileText, Calendar, RefreshCw, Activity } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { formatCurrency, formatDateTimeForDisplay, formatStatusLabel } from "@/lib/utils"
import { useAuth } from "@/contexts/AuthContext"

interface DashboardStats {
  totalRevenue: number
  totalPatients: number
  pendingBills: number
  todayAppointments: number
  queueSize: number
  nextPatient?: {
    name: string
    time: string
    status: string
  } | null
  recentActivity: Array<{
    type: string
    id: string
    description: string
    status: string
    amount?: number
    date: string
  }>
}

interface ReportExtras {
  activeUsers: number | null
  inactiveUsers: number | null
  activeServices: number | null
  inactiveServices: number | null
}

export function ReportsView() {
  const { user } = useAuth()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [extras, setExtras] = useState<ReportExtras>({
    activeUsers: null,
    inactiveUsers: null,
    activeServices: null,
    inactiveServices: null,
  })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null)
  const { toast } = useToast()
  const isAdmin = user?.role === "admin"

  const fetchStats = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    const [statsRes, usersRes, servicesRes] = await Promise.all([
      api.dashboard.getStats<DashboardStats>(),
      isAdmin ? api.users.getAll() : Promise.resolve(null),
      api.services.getAll({ active: "all" }),
    ])

    if (statsRes.error || !statsRes.data) {
      toast({
        title: "Failed to load reports",
        description: statsRes.error || "Please try again.",
        variant: "destructive",
      })
      setStats(null)
      setLoading(false)
      setRefreshing(false)
      return
    }

    setStats(statsRes.data)

    if (usersRes && !usersRes.error && usersRes.data) {
      const users = Array.isArray((usersRes.data as any).users) ? (usersRes.data as any).users : []
      const activeUsers = users.filter((u: any) => u.isActive).length
      setExtras((prev) => ({
        ...prev,
        activeUsers,
        inactiveUsers: users.length - activeUsers,
      }))
    } else if (!isAdmin) {
      setExtras((prev) => ({
        ...prev,
        activeUsers: null,
        inactiveUsers: null,
      }))
    }

    if (!servicesRes.error && servicesRes.data) {
      const services = Array.isArray(servicesRes.data) ? servicesRes.data : []
      const activeServices = services.filter((s: any) => s.active).length
      setExtras((prev) => ({
        ...prev,
        activeServices,
        inactiveServices: services.length - activeServices,
      }))
    }

    setLastUpdatedAt(new Date())
    setLoading(false)
    setRefreshing(false)
  }, [isAdmin, toast])

  useEffect(() => {
    if (user) {
      fetchStats()
    }
  }, [fetchStats, user])

  useEffect(() => {
    if (!user) return

    const timer = setInterval(() => {
      fetchStats(true)
    }, 30000)

    return () => clearInterval(timer)
  }, [fetchStats, user])

  if (!user) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading reports...
      </div>
    )
  }

  const exportCsv = () => {
    if (!stats) return
    const rows = [
      ["Metric", "Value"],
      ["Total Revenue", String(stats.totalRevenue)],
      ["Total Patients", String(stats.totalPatients)],
      ["Pending Bills", String(stats.pendingBills)],
      ["Today's Appointments", String(stats.todayAppointments)],
      ["Queue Size", String(stats.queueSize)],
      ["Active Users", String(extras.activeUsers ?? 0)],
      ["Inactive Users", String(extras.inactiveUsers ?? 0)],
      ["Active Services", String(extras.activeServices ?? 0)],
      ["Inactive Services", String(extras.inactiveServices ?? 0)],
    ]
    const csv = rows.map((r) => r.join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `report-summary-${new Date().toISOString().split("T")[0]}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading reports...
      </div>
    )
  }

  if (!stats) {
    return <div className="text-muted-foreground">Unable to load reports.</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Reports</h2>
          <p className="text-muted-foreground">Live operational and financial metrics</p>
          {lastUpdatedAt && (
            <p className="text-xs text-muted-foreground mt-1">
              Last updated: {lastUpdatedAt.toLocaleTimeString()}
            </p>
          )}
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Button className="w-full sm:w-auto" variant="outline" onClick={() => fetchStats(true)} disabled={refreshing}>
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </Button>
          <Button className="w-full sm:w-auto" onClick={exportCsv}>
            <Download className="h-4 w-4 mr-2" />
            Export Summary
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(stats.totalRevenue)}</div>
            <TrendingUp className="h-4 w-4 text-muted-foreground mt-2" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Patients</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalPatients}</div>
            <Users className="h-4 w-4 text-muted-foreground mt-2" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Pending Bills</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pendingBills}</div>
            <FileText className="h-4 w-4 text-muted-foreground mt-2" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Today's Appointments</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.todayAppointments}</div>
            <Calendar className="h-4 w-4 text-muted-foreground mt-2" />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {isAdmin ? (
          <>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Active Users</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{extras.activeUsers ?? 0}</div>
                <Activity className="h-4 w-4 text-muted-foreground mt-2" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Inactive Users</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{extras.inactiveUsers ?? 0}</div>
                <Activity className="h-4 w-4 text-muted-foreground mt-2" />
              </CardContent>
            </Card>
          </>
        ) : null}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Active Services</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{extras.activeServices ?? 0}</div>
            <Activity className="h-4 w-4 text-muted-foreground mt-2" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Inactive Services</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{extras.inactiveServices ?? 0}</div>
            <Activity className="h-4 w-4 text-muted-foreground mt-2" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
          <CardDescription>Latest appointments and billing events</CardDescription>
        </CardHeader>
        <CardContent>
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[100px]">Type</TableHead>
                <TableHead className="min-w-[220px]">Description</TableHead>
                <TableHead className="min-w-[120px]">Status</TableHead>
                <TableHead className="min-w-[120px]">Amount</TableHead>
                <TableHead className="min-w-[180px]">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.recentActivity.map((activity) => (
                <TableRow key={`${activity.type}-${activity.id}`}>
                  <TableCell className="capitalize">{activity.type}</TableCell>
                  <TableCell>{activity.description}</TableCell>
                  <TableCell>{formatStatusLabel(activity.status)}</TableCell>
                  <TableCell>{activity.amount !== undefined ? formatCurrency(activity.amount) : "-"}</TableCell>
                  <TableCell>{formatDateTimeForDisplay(activity.date)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {stats.recentActivity.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">No recent activity.</div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
