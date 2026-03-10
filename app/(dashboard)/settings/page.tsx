"use client"

import dynamic from "next/dynamic"
import { PageSkeleton } from "@/components/shared/loading-skeleton"

const SettingsView = dynamic(
  () => import("@/components/settings/settings-view").then((mod) => mod.SettingsView),
  {
    loading: () => <PageSkeleton />,
  },
)

export default function SettingsPage() {
  return <SettingsView />
}
