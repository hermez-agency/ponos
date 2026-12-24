import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"

/** The model of the ticket's next session: empty is the runner's. */
export const Route = createFileRoute("/api/tickets/$ticket/model")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(FIELDS)
        const done = call.console.tickets.setModel(id, text(given["model"]))
        call.done(id, "model", done.model)
        return call.json(done)
      },
    }),
  },
})
