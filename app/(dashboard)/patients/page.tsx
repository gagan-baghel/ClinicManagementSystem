"use client"

import { useAuth } from "@/contexts/AuthContext"
import { PatientManagement } from "@/components/patients/patient-management"
import { Skeleton } from "@/components/ui/skeleton"

export default function PatientsPage() {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  if (!user) {
    return <div>Please log in to view patients</div>
  }

  return <PatientManagement user={user} />
}
