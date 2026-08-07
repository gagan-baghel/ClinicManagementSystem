import { NextRequest, NextResponse } from "next/server"
import { requireAnyPermission } from "@/lib/rbac"
import { fetchAppointmentRealtimeEvents } from "@/lib/realtime"

export const dynamic = "force-dynamic"

function encodeSse(payload: unknown) {
  return `data: ${JSON.stringify(payload)}\n\n`
}

export async function GET(request: NextRequest) {
  const authResult = await requireAnyPermission(request, ["appointments:read"])
  if (!authResult.authorized) {
    return authResult.response
  }

  // Captured before the stream starts: the poller below runs on a timer,
  // outside this request's async context.
  const clinicId = authResult.user.clinicId

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encodeSse({ type: "connected", ok: true, at: new Date().toISOString() }))
      let cursorIso = new Date(Date.now() - 2000).toISOString()

      const poll = async () => {
        try {
          const events = await fetchAppointmentRealtimeEvents(clinicId, cursorIso, 200)
          if (events.length > 0) {
            events.forEach((event) => {
              controller.enqueue(encodeSse({ type: "appointment", ...event }))
            })
            cursorIso = events[events.length - 1].at
          }
        } catch {
          // keep connection alive even if one poll fails
        }
      }

      const heartbeat = setInterval(() => {
        controller.enqueue(`: heartbeat ${Date.now()}\n\n`)
      }, 25000)
      const poller = setInterval(() => {
        void poll()
      }, 1200)
      void poll()

      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat)
        clearInterval(poller)
        controller.close()
      })
    },
  })

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
