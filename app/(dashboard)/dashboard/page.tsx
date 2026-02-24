"use client"

import { DashboardOverview } from "@/components/dashboard/dashboard-overview"
import { useAuth } from "@/contexts/AuthContext"

export default function DashboardPage() {
  const { user } = useAuth()

  if (!user) {
    return <div>Loading...</div>
  }

  return <DashboardOverview user={user} />
}
