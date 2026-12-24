import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, TICKETS } from "../../../server/answers.ts"

const After = z.looseObject({ after: TICKETS })

/** Which tickets it waits for, all of them; a loop is refused, saying it. */
export const Route = createFileRoute("/api/tickets/$ticket/after")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(After)
        const done = call.console.tickets.setAfter(id, given.after)
        call.done(id, "after", done.named.join(", ") || "none")
        return call.json(done)
      },
    }),
  },
})
