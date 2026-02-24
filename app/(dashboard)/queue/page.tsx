"use client"

import { DoctorQueue } from "@/components/doctor/doctor-queue"
import { useAuth } from "@/contexts/AuthContext"
import { Skeleton } from "@/components/ui/skeleton"

export default function QueuePage() {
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
    return <div>Please log in to view the queue</div>
  }

  return <DoctorQueue doctorId={user.id} userRole={user.role} />
}
