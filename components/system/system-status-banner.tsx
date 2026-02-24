"use client"

import { useEffect, useState } from "react"
import { AlertTriangle } from "lucide-react"

type BackendStatusEvent = {
  online: boolean
  message?: string
  at?: string
}

export function SystemStatusBanner() {
  const [status, setStatus] = useState<BackendStatusEvent>({ online: true })

  useEffect(() => {
    const onStatus = (event: Event) => {
      const custom = event as CustomEvent<BackendStatusEvent>
      if (!custom.detail) return
      setStatus(custom.detail)
    }

    window.addEventListener("app:backend-status", onStatus)
    return () => window.removeEventListener("app:backend-status", onStatus)
  }, [])

  if (status.online) return null

  return (
    <div className="border-b border-amber-500/40 bg-amber-950/40 px-4 py-2 text-amber-100">
      <div className="flex items-center gap-2 text-sm">
        <AlertTriangle className="h-4 w-4" />
        <span className="font-medium">System notice:</span>
        <span>{status.message || "Backend is unavailable. Actions may fail until connection is restored."}</span>
      </div>
    </div>
  )
}

