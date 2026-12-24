import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"

/** The effort of the ticket's next session: empty is Claude Code's default. */
export const Route = createFileRoute("/api/tickets/$ticket/effort")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(FIELDS)
        const done = call.console.tickets.setEffort(id, text(given["effort"]))
        call.done(id, "effort", done.effort)
        return call.json(done)
      },
    }),
  },
})
