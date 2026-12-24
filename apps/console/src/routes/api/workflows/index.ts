import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { savedWorkflow, workflowsView } from "../../../server/views.ts"

export const Route = createFileRoute("/api/workflows/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(workflowsView(call.console)),
      POST: async (call) => call.json(savedWorkflow(call.console, "", await call.body(FIELDS))),
    }),
  },
})
