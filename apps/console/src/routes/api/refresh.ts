import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** « Resynchronise now »: the failed writes tried again, the conflicts let go of, the board read. */
export const Route = createFileRoute("/api/refresh")({
  server: {
    handlers: answered({
      POST: (call) => {
        call.console.outbox.retry()
        call.console.watch.nudge()
        return call.json({ ok: true })
      },
    }),
  },
})
