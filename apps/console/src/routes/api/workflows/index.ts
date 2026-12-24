import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { workflowsView } from "../../../server/views.ts"

export const Route = createFileRoute("/api/workflows/")({
  server: { handlers: answered({ GET: (call) => call.json(workflowsView(call.console)) }) },
})
