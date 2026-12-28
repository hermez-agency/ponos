import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../../server/answers.ts"
import { stoppedWorkflowRun } from "../../../../server/views.ts"

export const Route = createFileRoute("/api/workflow-runs/$run/stop")({
  server: {
    handlers: answered({
      POST: (call) => call.json(stoppedWorkflowRun(call.console, call.param("run", PAGE))),
    }),
  },
})
