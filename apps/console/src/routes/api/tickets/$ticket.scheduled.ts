import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

const Scheduled = z.looseObject({ scheduled: textField("") })

/** Hold a ticket back until a moment, move it, or remove it (« Launch now ») with "". */
export const Route = createFileRoute("/api/tickets/$ticket/scheduled")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(Scheduled)
        const done = call.console.tickets.setScheduled(id, given.scheduled)
        call.done(id, "scheduled", done.scheduled || "now")
        return call.json(done)
      },
    }),
  },
})
