"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Search, Edit, Phone, Loader2, FileText } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/components/ui/use-toast"
import { api } from "@/lib/api-client"
import { formatDateForDisplay } from "@/lib/utils"

interface User {
  id: string
  name: string
  role: "admin" | "receptionist" | "doctor"
  clinicId: string
}

interface PatientRow {
  id: string
  name: string
  age: number
  gender: string
  phone: string
  bloodGroup?: string
  status: "Active" | "Inactive"
  lastVisit: string
}

interface PatientManagementProps {
  user: User
}

const bloodGroups = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]

export function PatientManagement({ user }: PatientManagementProps) {
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "Active" | "Inactive">("all")
  const [patients, setPatients] = useState<PatientRow[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<PatientRow | null>(null)
  const { toast } = useToast()
  const requestSeq = useRef(0)

  const [formData, setFormData] = useState({
    name: "",
    age: "",
    gender: "Male",
    phone: "",
    bloodGroup: "",
    address: "",
  })

  const canWrite = user.role !== "doctor"
  const isDoctor = user.role === "doctor"

  const fetchPatients = useCallback(async () => {
    const currentRequest = ++requestSeq.current
    setLoading(true)
    try {
      const response = await api.patients.getAll({ limit: 300, search: searchTerm || undefined })
      if (currentRequest !== requestSeq.current) return

      if (response.error || !response.data) {
        toast({
          title: "Failed to load patients",
          description: response.error || "Please try again.",
          variant: "destructive",
        })
        setPatients([])
        setLoading(false)
        return
      }

      const list = Array.isArray(response.data) ? response.data : []
      setPatients(
        list.map((p: any) => ({
          id: p.id,
          name: p.name,
          age: p.age,
          gender: p.gender,
          phone: p.phone,
          bloodGroup: p.bloodGroup || "",
          status: p.status || "Active",
          lastVisit: p.lastVisit,
        })),
      )
    } catch (error) {
      if (currentRequest !== requestSeq.current) return
      setPatients([])
      toast({
        title: "Failed to load patients",
        description: "Unexpected client error while fetching records.",
        variant: "destructive",
      })
    } finally {
      if (currentRequest === requestSeq.current) {
        setLoading(false)
      }
    }
  }, [searchTerm, toast])

  useEffect(() => {
    const timeout = setTimeout(() => {
      fetchPatients()
    }, 250)
    return () => clearTimeout(timeout)
  }, [fetchPatients])

  const filteredPatients = useMemo(
    () =>
      patients.filter((p) => (statusFilter === "all" ? true : p.status === statusFilter)),
    [patients, statusFilter],
  )

  const resetForm = () => {
    setFormData({
      name: "",
      age: "",
      gender: "Male",
      phone: "",
      bloodGroup: "",
      address: "",
    })
    setEditing(null)
  }

  const openEdit = (patient: PatientRow) => {
    setEditing(patient)
    setFormData({
      name: patient.name,
      age: String(patient.age),
      gender: patient.gender,
      phone: patient.phone,
      bloodGroup: patient.bloodGroup || "",
      address: "",
    })
    setOpen(true)
  }

  const savePatient = async () => {
    if (!formData.name || !formData.age || !formData.gender || !formData.phone) {
      toast({
        title: "Missing fields",
        description: "Name, age, gender and phone are required.",
        variant: "destructive",
      })
      return
    }

    setSaving(true)
    const payload = {
      name: formData.name,
      age: Number.parseInt(formData.age, 10),
      gender: formData.gender,
      phone: formData.phone,
      bloodGroup: formData.bloodGroup || undefined,
      address: formData.address || undefined,
    }

    if (!editing) {
      setSaving(false)
      toast({
        title: "Patient creation moved",
        description: "Use Add Patient page for new registrations.",
        variant: "destructive",
      })
      return
    }

    const response = await api.patients.update(editing.id, payload)

    setSaving(false)
    if (response.error) {
      toast({
        title: "Failed to save patient",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Patient updated",
      description: `${formData.name} has been saved.`,
    })
    setOpen(false)
    resetForm()
    fetchPatients()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Patients</h2>
          <p className="text-muted-foreground">
            {isDoctor
              ? "Search patients and open diagnosis/consultation history."
              : "View and edit patient records. New patients are added from Add Patient page."}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Patient Directory</CardTitle>
          <CardDescription>Live records from database</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8"
              />
            </div>
            <Select value={statusFilter} onValueChange={(v: "all" | "Active" | "Inactive") => setStatusFilter(v)}>
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={fetchPatients}>Refresh</Button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading patients...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Age/Gender</TableHead>
                    {!isDoctor && <TableHead>Contact</TableHead>}
                    {!isDoctor && <TableHead>Blood Group</TableHead>}
                    {!isDoctor && <TableHead>Status</TableHead>}
                    <TableHead>Last Visit</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPatients.map((patient) => (
                    <TableRow key={patient.id}>
                      <TableCell className="font-medium">{patient.name}</TableCell>
                      <TableCell>{patient.age} / {patient.gender}</TableCell>
                      {!isDoctor && (
                        <TableCell className="flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {patient.phone}
                        </TableCell>
                      )}
                      {!isDoctor && <TableCell>{patient.bloodGroup || "-"}</TableCell>}
                      {!isDoctor && (
                        <TableCell>
                          <Badge variant={patient.status === "Active" ? "default" : "secondary"}>{patient.status}</Badge>
                        </TableCell>
                      )}
                      <TableCell>{formatDateForDisplay(patient.lastVisit)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          <Button asChild size="sm">
                            <Link href={`/patients/${patient.id}`}>
                              <FileText className="h-4 w-4 mr-1" />
                              View Details
                            </Link>
                          </Button>
                          {canWrite && (
                          <Button size="sm" variant="outline" onClick={() => openEdit(patient)}>
                            <Edit className="h-4 w-4 mr-1" />
                            Edit
                          </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {filteredPatients.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">No patients found.</div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Patient</DialogTitle>
            <DialogDescription>Update patient details</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Name</Label>
              <Input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Age</Label>
                <Input type="number" value={formData.age} onChange={(e) => setFormData({ ...formData, age: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Gender</Label>
                <Select value={formData.gender} onValueChange={(value) => setFormData({ ...formData, gender: value })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Male">Male</SelectItem>
                    <SelectItem value="Female">Female</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Phone</Label>
              <Input value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Blood Group</Label>
              <Select
                value={formData.bloodGroup || "none"}
                onValueChange={(value) => setFormData({ ...formData, bloodGroup: value === "none" ? "" : value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select blood group" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {bloodGroups.map((group) => (
                    <SelectItem key={group} value={group}>
                      {group}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Address</Label>
              <Input value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} />
            </div>
            <Button onClick={savePatient} disabled={saving} className="w-full">
              {saving ? "Saving..." : "Update Patient"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
