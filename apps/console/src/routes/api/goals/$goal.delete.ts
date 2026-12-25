import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/goals/$goal/delete")({
  server: { handlers: answered({ POST: (call) => call.json(call.console.goals.delete(call.param("goal", PAGE))) }) },
})
