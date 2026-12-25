import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../../../server/answers.ts"
import { cancelUnblocking, doneUnblocking, keepUnblocking } from "../../../../../server/machine/unblocking.ts"

/** The panel of a ticket being unblocked: still open, done with, or cancelled. */
export const Route = createFileRoute("/api/machine/unblock/$ticket/$action")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const action = call.param("action", /keep|done|cancel/)
        if (action === "done") {
          const decided = await doneUnblocking(call.console, id, call.signed())
          call.done(id, "decided", "done-retry")
          return call.json(decided)
        }
        if (action === "keep") keepUnblocking(call.console, id)
        else await cancelUnblocking(call.console, id)
        return call.json({ ok: true })
      },
    }),
  },
})
