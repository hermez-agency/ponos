import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/goals/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(call.console.goals.all()),
      POST: async (call) => call.json(call.console.goals.create(await call.body(FIELDS))),
    }),
  },
})
