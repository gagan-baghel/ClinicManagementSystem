"use client"

import dynamic from "next/dynamic"
import { useAuth } from "@/contexts/AuthContext"
import { DashboardSkeleton } from "@/components/shared/loading-skeleton"

const DashboardOverview = dynamic(
  () => import("@/components/dashboard/dashboard-overview").then((mod) => mod.DashboardOverview),
  {
    loading: () => <DashboardSkeleton />,
  },
)

export default function DashboardPage() {
  const { user } = useAuth()

  if (!user) {
    return <div>Loading...</div>
  }

  return <DashboardOverview user={user} />
}
