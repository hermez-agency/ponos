import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../server/answers.ts"
import { workflowView } from "../../../server/views.ts"

export const Route = createFileRoute("/api/workflows/$workflow")({
  server: { handlers: answered({ GET: (call) => call.json(workflowView(call.console, call.param("workflow", PAGE))) }) },
})
