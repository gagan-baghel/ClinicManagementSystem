"use client"

import { DoctorQueue } from "@/components/doctor/doctor-queue"
import { DoctorHistory } from "@/components/doctor/doctor-history"
import { useAuth } from "@/contexts/AuthContext"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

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

  if (user.role === "doctor") {
    return (
      <Tabs defaultValue="queue" className="space-y-4">
        <TabsList className="h-auto grid w-full max-w-sm grid-cols-2 gap-1">
          <TabsTrigger value="queue">Queue</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="queue" className="space-y-4">
          <DoctorQueue doctorId={user.id} userRole={user.role} />
        </TabsContent>
        <TabsContent value="history" className="space-y-4">
          <DoctorHistory doctorId={user.id} />
        </TabsContent>
      </Tabs>
    )
  }

  return <DoctorQueue doctorId={user.id} userRole={user.role} />
}
