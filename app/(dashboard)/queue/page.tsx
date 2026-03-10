"use client"

import dynamic from "next/dynamic"
import { useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { PageSkeleton } from "@/components/shared/loading-skeleton"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

const DoctorQueue = dynamic(
  () => import("@/components/doctor/doctor-queue").then((mod) => mod.DoctorQueue),
  {
    loading: () => <PageSkeleton />,
  },
)

const DoctorHistory = dynamic(
  () => import("@/components/doctor/doctor-history").then((mod) => mod.DoctorHistory),
  {
    loading: () => <PageSkeleton />,
  },
)

type QueueTab = "queue" | "history"

export default function QueuePage() {
  const { user, isLoading } = useAuth()
  const [activeTab, setActiveTab] = useState<QueueTab>("queue")
  const [loadedTabs, setLoadedTabs] = useState<Record<QueueTab, boolean>>({
    queue: true,
    history: false,
  })

  const handleTabChange = (value: string) => {
    const nextTab = value as QueueTab
    setActiveTab(nextTab)
    setLoadedTabs((current) => (current[nextTab] ? current : { ...current, [nextTab]: true }))
  }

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
      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
        <TabsList className="h-auto grid w-full max-w-sm grid-cols-2 gap-1">
          <TabsTrigger value="queue">Queue</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent
          value="queue"
          forceMount
          className={cn("space-y-4", activeTab !== "queue" && "hidden")}
        >
          <DoctorQueue doctorId={user.id} userRole={user.role} />
        </TabsContent>
        <TabsContent
          value="history"
          forceMount
          className={cn("space-y-4", activeTab !== "history" && "hidden")}
        >
          {loadedTabs.history ? <DoctorHistory doctorId={user.id} /> : null}
        </TabsContent>
      </Tabs>
    )
  }

  return <DoctorQueue doctorId={user.id} userRole={user.role} />
}
