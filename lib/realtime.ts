import db from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { currentClinicId, withoutTenantScope } from "@/lib/tenant-context";

type AppointmentRealtimeAction = "created" | "updated" | "deleted"

export interface AppointmentRealtimeEvent {
  action: AppointmentRealtimeAction
  appointmentId: string
  at: string
}

function isAppointmentRealtimeEvent(value: unknown): value is AppointmentRealtimeEvent {
  if (!value || typeof value !== "object") return false
  const payload = value as Record<string, unknown>
  return (
    typeof payload.action === "string" &&
    typeof payload.appointmentId === "string" &&
    typeof payload.at === "string"
  )
}

type AppointmentListener = (event: AppointmentRealtimeEvent) => void

type RealtimeStore = {
  appointmentListeners: Set<AppointmentListener>
}

declare global {
  // eslint-disable-next-line no-var
  var __realtimeStore__: RealtimeStore | undefined
}

const store: RealtimeStore =
  globalThis.__realtimeStore__ ||
  {
    appointmentListeners: new Set<AppointmentListener>(),
  }

if (!globalThis.__realtimeStore__) {
  globalThis.__realtimeStore__ = store
}

export function subscribeAppointments(listener: AppointmentListener) {
  store.appointmentListeners.add(listener)
  return () => {
    store.appointmentListeners.delete(listener)
  }
}

/**
 * clinicId is passed explicitly rather than read from the ambient tenant
 * context: the SSE route polls this from a setInterval callback that outlives
 * the request, and a security boundary should not depend on async-context
 * propagation through timers.
 */
export async function fetchAppointmentRealtimeEvents(
  clinicId: string,
  sinceIso: string,
  limit: number = 100
): Promise<AppointmentRealtimeEvent[]> {
  const since = new Date(sinceIso)
  if (Number.isNaN(since.getTime())) {
    return []
  }

  const rows = await withoutTenantScope(() =>
    db.realtimeEvent.findMany({
      where: {
        clinicId,
        channel: "appointments",
        createdAt: { gt: since },
      },
      orderBy: { createdAt: "asc" },
      take: limit,
    })
  )

  return rows
    .map((row) => row.payload as unknown)
    .filter(isAppointmentRealtimeEvent)
}

export function publishAppointmentRealtimeEvent(action: AppointmentRealtimeAction, appointmentId: string) {
  const event: AppointmentRealtimeEvent = {
    action,
    appointmentId,
    at: new Date().toISOString(),
  }

  // Persist events so updates remain visible across multi-instance deployments.
  void db.realtimeEvent
    .create({
      data: {
        clinicId: currentClinicId(),
        channel: "appointments",
        payload: event as unknown as Prisma.InputJsonValue,
      },
    })
    .catch(() => {
      // Keep request flow resilient if realtime persistence fails.
    })

  store.appointmentListeners.forEach((listener) => {
    try {
      listener(event)
    } catch {
      // Keep fanout resilient; one broken listener should not block others.
    }
  })
}
