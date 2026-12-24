import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/tickets/$ticket/priority")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(FIELDS)
        const done = call.console.tickets.setPriority(id, given["priority"])
        call.done(id, "priority", text(given["priority"]))
        return call.json(done)
      },
    }),
  },
})
