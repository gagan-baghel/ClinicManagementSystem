type AppointmentRealtimeAction = "created" | "updated" | "deleted"

export interface AppointmentRealtimeEvent {
  action: AppointmentRealtimeAction
  appointmentId: string
  at: string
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

export function publishAppointmentRealtimeEvent(action: AppointmentRealtimeAction, appointmentId: string) {
  const event: AppointmentRealtimeEvent = {
    action,
    appointmentId,
    at: new Date().toISOString(),
  }

  store.appointmentListeners.forEach((listener) => {
    try {
      listener(event)
    } catch {
      // Keep fanout resilient; one broken listener should not block others.
    }
  })
}
