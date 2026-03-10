"use client"

import dynamic from "next/dynamic"
import { PageSkeleton } from "@/components/shared/loading-skeleton"

const ReportsView = dynamic(
  () => import("@/components/reports/reports-view").then((mod) => mod.ReportsView),
  {
    loading: () => <PageSkeleton />,
  },
)

export default function ReportsPage() {
  return <ReportsView />
}
