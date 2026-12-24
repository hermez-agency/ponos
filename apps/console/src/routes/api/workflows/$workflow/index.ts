import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, PAGE } from "../../../../server/answers.ts"
import { savedWorkflow, workflowView } from "../../../../server/views.ts"

export const Route = createFileRoute("/api/workflows/$workflow/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(workflowView(call.console, call.param("workflow", PAGE))),
      POST: async (call) => {
        const id = call.param("workflow", PAGE)
        return call.json(savedWorkflow(call.console, id, await call.body(FIELDS)))
      },
    }),
  },
})
