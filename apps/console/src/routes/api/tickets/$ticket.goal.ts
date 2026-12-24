import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/tickets/$ticket/goal")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(FIELDS)
        const done = call.console.tickets.setGoal(id, text(given["goal"]))
        call.done(id, "goal", text(given["goal"]))
        return call.json(done)
      },
    }),
  },
})
