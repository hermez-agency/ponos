import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/tickets/$ticket/workflows")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const { workflow } = await call.body(FIELDS)
        const run = call.console.tickets.launchWorkflow(id, text(workflow))
        call.done(id, "workflow", run.name)
        return call.json(run)
      },
    }),
  },
})
