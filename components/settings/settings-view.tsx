"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Plus, Loader2, RefreshCw } from "lucide-react"
import { api } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"
import { CreateUserDialog } from "@/components/users/create-user-dialog"
import { useAuth } from "@/contexts/AuthContext"
import { formatCurrency } from "@/lib/utils"
import { AiConfigurationPanel } from "@/components/settings/ai-configuration-panel"

interface PlatformUser {
  id: string
  name: string
  email: string
  role: "admin" | "doctor" | "receptionist"
  isActive: boolean
  lastLoginAt?: string | null
}

interface ServiceRow {
  id: string
  name: string
  price: number
  active: boolean
}

export function SettingsView() {
  const { user: currentUser } = useAuth()
  const { toast } = useToast()
  const isAdmin = currentUser?.role === "admin"

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [users, setUsers] = useState<PlatformUser[]>([])
  const [services, setServices] = useState<ServiceRow[]>([])
  const [savingService, setSavingService] = useState(false)
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null)
  const [updatingRoleUserId, setUpdatingRoleUserId] = useState<string | null>(null)
  const [updatingServiceId, setUpdatingServiceId] = useState<string | null>(null)

  const [searchUser, setSearchUser] = useState("")
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "doctor" | "receptionist">("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all")

  const [newService, setNewService] = useState({ name: "", price: "" })

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    const [usersRes, servicesRes] = await Promise.all([
      api.users.getAll(),
      api.services.getAll({ active: "all" }),
    ])

    if (usersRes.error) {
      toast({
        title: "Failed to load users",
        description: usersRes.error,
        variant: "destructive",
      })
      setUsers([])
    } else {
      const userRows = Array.isArray((usersRes.data as any)?.users) ? (usersRes.data as any).users : []
      setUsers(
        userRows.map((u: any) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          isActive: !!u.isActive,
          lastLoginAt: u.lastLoginAt,
        })),
      )
    }

    if (servicesRes.error) {
      toast({
        title: "Failed to load services",
        description: servicesRes.error,
        variant: "destructive",
      })
      setServices([])
    } else {
      const serviceList = Array.isArray(servicesRes.data) ? servicesRes.data : []
      setServices(
        serviceList.map((s: any) => ({
          id: s.id,
          name: s.name,
          price: s.price,
          active: !!s.active,
        })),
      )
    }

    setLoading(false)
    setRefreshing(false)
  }, [toast])

  useEffect(() => {
    if (isAdmin) {
      loadData()
    }
  }, [isAdmin, loadData])

  if (!currentUser) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading settings...
      </div>
    )
  }

  if (!isAdmin) {
    return null
  }

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const text = `${u.name} ${u.email}`.toLowerCase()
      const searchOk = text.includes(searchUser.toLowerCase())
      const roleOk = roleFilter === "all" ? true : u.role === roleFilter
      const statusOk =
        statusFilter === "all" ? true : statusFilter === "active" ? u.isActive : !u.isActive
      return searchOk && roleOk && statusOk
    })
  }, [users, searchUser, roleFilter, statusFilter])

  const toggleUserStatus = async (targetUser: PlatformUser) => {
    if (targetUser.id === currentUser?.id && targetUser.isActive) {
      toast({
        title: "Cannot deactivate current account",
        description: "Please use another admin account if you need to deactivate this one.",
        variant: "destructive",
      })
      return
    }

    setUpdatingUserId(targetUser.id)
    const response = await api.users.update(targetUser.id, { isActive: !targetUser.isActive })
    setUpdatingUserId(null)

    if (response.error) {
      toast({
        title: "Failed to update user status",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: `User ${targetUser.isActive ? "deactivated" : "activated"}`,
      description: `${targetUser.name} is now ${targetUser.isActive ? "inactive" : "active"}.`,
    })

    setUsers((prev) =>
      prev.map((u) => (u.id === targetUser.id ? { ...u, isActive: !targetUser.isActive } : u)),
    )
  }

  const changeUserRole = async (
    targetUser: PlatformUser,
    nextRole: Extract<PlatformUser["role"], "doctor" | "receptionist">,
  ) => {
    if (targetUser.role === nextRole) return

    if (targetUser.id === currentUser?.id) {
      toast({
        title: "Cannot change current account role",
        description: "Use another admin account if you need to adjust this role.",
        variant: "destructive",
      })
      return
    }

    if (targetUser.role === "admin") {
      toast({
        title: "Admin role cannot be changed here",
        description: "Create or manage admin accounts through admin setup flow.",
        variant: "destructive",
      })
      return
    }

    setUpdatingRoleUserId(targetUser.id)
    const response = await api.users.update(targetUser.id, { role: nextRole })
    setUpdatingRoleUserId(null)

    if (response.error) {
      toast({
        title: "Failed to change role",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, role: nextRole } : u)))
    toast({
      title: "Role updated",
      description: `${targetUser.name} is now assigned as ${nextRole}.`,
    })
  }

  const toggleServiceStatus = async (service: ServiceRow) => {
    setUpdatingServiceId(service.id)
    const response = await api.services.update(service.id, { active: !service.active })
    setUpdatingServiceId(null)

    if (response.error) {
      toast({
        title: "Failed to update service",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    setServices((prev) =>
      prev.map((s) => (s.id === service.id ? { ...s, active: !service.active } : s)),
    )

    toast({
      title: `Service ${service.active ? "deactivated" : "activated"}`,
      description: `${service.name} is now ${service.active ? "inactive" : "active"}.`,
    })
  }

  const createService = async () => {
    if (!newService.name || !newService.price) {
      toast({
        title: "Missing service details",
        description: "Enter service name and price.",
        variant: "destructive",
      })
      return
    }

    setSavingService(true)
    const response = await api.services.create({
      name: newService.name,
      price: Number(newService.price),
      active: true,
    })
    setSavingService(false)

    if (response.error || !response.data) {
      toast({
        title: "Failed to create service",
        description: response.error || "Please try again.",
        variant: "destructive",
      })
      return
    }

    const created = response.data as any
    setServices((prev) => [...prev, { id: created.id, name: created.name, price: created.price, active: !!created.active }])
    setNewService({ name: "", price: "" })
    toast({ title: "Service created" })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading settings...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Settings</h2>
          <p className="text-muted-foreground">Admin controls for platform users and services</p>
        </div>
        <Button className="w-full sm:w-auto" variant="outline" onClick={() => loadData(true)} disabled={refreshing}>
          {refreshing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
          Refresh
        </Button>
      </div>

      <Tabs defaultValue="users" className="space-y-4">
        <div className="overflow-x-auto pb-1">
          <TabsList className="h-auto min-w-max gap-1">
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="services">Services</TabsTrigger>
            <TabsTrigger value="ai">AI Assistant</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="users">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle>Platform Users</CardTitle>
                  <CardDescription>
                    Active users can log in and access APIs. Inactive users are blocked.
                  </CardDescription>
                </div>
                <CreateUserDialog onUserCreated={() => loadData(true)} />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <Input
                  placeholder="Search name or email"
                  value={searchUser}
                  onChange={(e) => setSearchUser(e.target.value)}
                />
                <Select value={roleFilter} onValueChange={(v: "all" | "admin" | "doctor" | "receptionist") => setRoleFilter(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All roles</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="doctor">Doctor</SelectItem>
                    <SelectItem value="receptionist">Receptionist</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={(v: "all" | "active" | "inactive") => setStatusFilter(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
                <div className="text-sm text-muted-foreground flex items-center">
                  {filteredUsers.length} users
                </div>
              </div>

              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Active</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((platformUser) => (
                    <TableRow key={platformUser.id}>
                      <TableCell className="font-medium">{platformUser.name}</TableCell>
                      <TableCell className="max-w-[220px] break-words">{platformUser.email}</TableCell>
                      <TableCell className="capitalize">
                        {platformUser.role === "admin" ? (
                          <Badge variant="destructive">Admin</Badge>
                        ) : (
                          <Select
                            value={platformUser.role}
                            onValueChange={(v: "doctor" | "receptionist") => changeUserRole(platformUser, v)}
                            disabled={updatingRoleUserId === platformUser.id}
                          >
                            <SelectTrigger className="h-8 w-[150px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="doctor">Doctor</SelectItem>
                              <SelectItem value="receptionist">Receptionist</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                      </TableCell>
                      <TableCell>{platformUser.isActive ? "Active" : "Inactive"}</TableCell>
                      <TableCell>
                        <Switch
                          checked={platformUser.isActive}
                          onCheckedChange={() => toggleUserStatus(platformUser)}
                          disabled={updatingUserId === platformUser.id}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {filteredUsers.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">No users found.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="services">
          <Card>
            <CardHeader>
              <CardTitle>Services</CardTitle>
              <CardDescription>
                Active services are available in billing/appointments. Inactive services are hidden from use.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_160px_auto]">
                <div>
                  <Label className="sr-only">Service Name</Label>
                  <Input
                    placeholder="Service name"
                    value={newService.name}
                    onChange={(e) => setNewService({ ...newService, name: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="sr-only">Price</Label>
                  <Input
                    type="number"
                    placeholder="Price"
                    value={newService.price}
                    onChange={(e) => setNewService({ ...newService, price: e.target.value })}
                  />
                </div>
                <Button className="w-full sm:w-auto" onClick={createService} disabled={savingService}>
                  {savingService ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
                  Add
                </Button>
              </div>

              <Table className="min-w-[560px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Active</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {services.map((service) => (
                    <TableRow key={service.id}>
                      <TableCell className="font-medium">{service.name}</TableCell>
                      <TableCell>{formatCurrency(service.price)}</TableCell>
                      <TableCell>{service.active ? "Active" : "Inactive"}</TableCell>
                      <TableCell>
                        <Switch
                          checked={service.active}
                          onCheckedChange={() => toggleServiceStatus(service)}
                          disabled={updatingServiceId === service.id}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {services.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">No services found.</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ai">
          <AiConfigurationPanel />
        </TabsContent>
      </Tabs>
    </div>
  )
}
