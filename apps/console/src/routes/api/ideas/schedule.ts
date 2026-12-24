import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { ideaPlan, savedPlan } from "../../../server/idea-plan.ts"

export const Route = createFileRoute("/api/ideas/schedule")({
  server: {
    handlers: answered({
      GET: (call) => call.json(ideaPlan(call.console)),
      POST: async (call) => call.json(savedPlan(call.console, await call.body(FIELDS))),
    }),
  },
})
