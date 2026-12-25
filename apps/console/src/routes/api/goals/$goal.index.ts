import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, PAGE } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/goals/$goal/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.param("goal", PAGE)
        return call.json(call.console.goals.save(id, await call.body(FIELDS)))
      },
    }),
  },
})
