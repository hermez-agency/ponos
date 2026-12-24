import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"

/** The ticket's own Force validated: « inherit », « forced » or « free ». */
export const Route = createFileRoute("/api/tickets/$ticket/validation")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(FIELDS)
        const done = call.console.tickets.setValidation(id, text(given["validation"]))
        call.done(id, "validation", done.validation || "inherit")
        return call.json(done)
      },
    }),
  },
})
