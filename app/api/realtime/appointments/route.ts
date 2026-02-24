import { NextRequest, NextResponse } from "next/server"
import { requireAnyPermission } from "@/lib/rbac"
import { subscribeAppointments, type AppointmentRealtimeEvent } from "@/lib/realtime"

export const dynamic = "force-dynamic"

function encodeSse(payload: unknown) {
  return `data: ${JSON.stringify(payload)}\n\n`
}

export async function GET(request: NextRequest) {
  const authResult = await requireAnyPermission(request, ["appointments:read"])
  if (!authResult.authorized) {
    return authResult.response
  }

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encodeSse({ type: "connected", ok: true, at: new Date().toISOString() }))

      const unsubscribe = subscribeAppointments((event: AppointmentRealtimeEvent) => {
        controller.enqueue(encodeSse({ type: "appointment", ...event }))
      })

      const heartbeat = setInterval(() => {
        controller.enqueue(`: heartbeat ${Date.now()}\n\n`)
      }, 25000)

      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat)
        unsubscribe()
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
