"use client"

import { useAuth } from "@/contexts/AuthContext"
import dynamic from "next/dynamic"
import { PageSkeleton } from "@/components/shared/loading-skeleton"
import { Skeleton } from "@/components/ui/skeleton"

const PrescriptionManagement = dynamic(
  () => import("@/components/doctor/prescription-management").then((mod) => mod.PrescriptionManagement),
  {
    loading: () => <PageSkeleton />,
  },
)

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
