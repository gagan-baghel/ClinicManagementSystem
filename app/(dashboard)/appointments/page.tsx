"use client"

import dynamic from "next/dynamic"
import { useAuth } from "@/contexts/AuthContext"
import { PageSkeleton } from "@/components/shared/loading-skeleton"
import { Skeleton } from "@/components/ui/skeleton"

const AppointmentManagement = dynamic(
  () => import("@/components/appointments/appointment-management").then((mod) => mod.AppointmentManagement),
  {
    loading: () => <PageSkeleton />,
  },
)

export default function AppointmentsPage() {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  if (!user) {
    return <div>Please log in to view appointments</div>
  }

  return <AppointmentManagement user={user} />
}
