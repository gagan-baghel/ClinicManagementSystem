"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ArrowLeft, Loader2 } from "lucide-react"
import { api } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"

interface PatientDetailsViewProps {
  patientId: string
}

export function PatientDetailsView({ patientId }: PatientDetailsViewProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [patient, setPatient] = useState<any>(null)

  useEffect(() => {
    const loadPatient = async () => {
      setLoading(true)
      const response = await api.patients.getById(patientId)
      setLoading(false)
      if (response.error || !response.data) {
        toast({
          title: "Failed to load patient details",
          description: response.error || "Please try again.",
          variant: "destructive",
        })
        return
      }
      setPatient(response.data)
    }

    loadPatient()
  }, [patientId, toast])

  const recentEncounters = useMemo(() => {
    if (!patient?.encounters || !Array.isArray(patient.encounters)) return []
    return patient.encounters.slice(0, 5)
  }, [patient])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading patient details...
      </div>
    )
  }

  if (!patient) {
    return <div className="text-muted-foreground">Patient not found.</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Patient Details</h2>
          <p className="text-muted-foreground">Comprehensive profile and visit history</p>
        </div>
        <Button variant="outline" onClick={() => router.push("/patients")}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Patients
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{patient.name}</CardTitle>
          <CardDescription>
            {patient.gender} • {patient.age} years • {patient.phone}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div><span className="font-medium">Blood Group:</span> {patient.bloodGroup || "Not specified"}</div>
            <div><span className="font-medium">Status:</span> <Badge variant={patient.status === "Active" ? "default" : "secondary"}>{patient.status}</Badge></div>
            <div><span className="font-medium">Last Visit:</span> {patient.lastVisit ? new Date(patient.lastVisit).toLocaleDateString() : "-"}</div>
            <div><span className="font-medium">Address:</span> {patient.address || "-"}</div>
          </div>

          <div className="mt-4 rounded border p-3 text-sm">
            <div className="font-medium mb-1">Insurance</div>
            {patient.insuranceInfo?.provider ? (
              <div className="space-y-1 text-muted-foreground">
                <div><span className="font-medium text-foreground">Provider:</span> {patient.insuranceInfo.provider}</div>
                <div><span className="font-medium text-foreground">Policy Number:</span> {patient.insuranceInfo.policyNumber || "-"}</div>
                <div><span className="font-medium text-foreground">Valid Until:</span> {patient.insuranceInfo.validUntil ? new Date(patient.insuranceInfo.validUntil).toLocaleDateString() : "-"}</div>
              </div>
            ) : (
              <div className="text-muted-foreground">No insurance details on file.</div>
            )}
          </div>

          <div className="mt-4">
            <span className="font-medium text-sm">Allergies:</span>
            <div className="flex flex-wrap gap-2 mt-2">
              {(patient.allergies || []).length > 0 ? (
                (patient.allergies || []).map((a: string, i: number) => (
                  <Badge key={`${a}-${i}`} variant="destructive">{a}</Badge>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">No known allergies</span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Previous Visit Details</CardTitle>
          <CardDescription>Latest consultation/diagnosis records</CardDescription>
        </CardHeader>
        <CardContent>
          {recentEncounters.length === 0 ? (
            <div className="text-muted-foreground">No previous encounter history.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Chief Complaint</TableHead>
                  <TableHead>Diagnosis</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentEncounters.map((enc: any) => (
                  <TableRow key={enc.id}>
                    <TableCell>{new Date(enc.encounterDate || enc.updatedAt).toLocaleDateString()}</TableCell>
                    <TableCell>{enc.doctor?.name || "-"}</TableCell>
                    <TableCell>{enc.chiefComplaint || "-"}</TableCell>
                    <TableCell>{enc.diagnosis || "-"}</TableCell>
                    <TableCell>{enc.status || "-"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
