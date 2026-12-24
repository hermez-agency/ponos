import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../../server/answers.ts"
import { workflowRunView } from "../../../../server/views.ts"

export const Route = createFileRoute("/api/workflow-runs/$run/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(workflowRunView(call.console, call.param("run", PAGE))),
    }),
  },
})
