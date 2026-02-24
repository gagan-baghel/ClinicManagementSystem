"use client"

import { useAuth } from "@/contexts/AuthContext"
import { PrescriptionManagement } from "@/components/doctor/prescription-management"
import { Skeleton } from "@/components/ui/skeleton"

export default function PrescriptionsPage() {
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
    return <div>Please log in to view prescriptions</div>
  }

  return <PrescriptionManagement doctorId={user.id} />
}
