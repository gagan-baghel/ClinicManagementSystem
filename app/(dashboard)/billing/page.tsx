"use client"

import dynamic from "next/dynamic"
import { PageSkeleton } from "@/components/shared/loading-skeleton"

const BillingManagement = dynamic(
  () => import("@/components/billing/billing-management").then((mod) => mod.BillingManagement),
  {
    loading: () => <PageSkeleton />,
  },
)

export default function BillingPage() {
  return <BillingManagement />
}
