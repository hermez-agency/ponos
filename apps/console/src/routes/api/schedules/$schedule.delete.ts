import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/schedules/$schedule/delete")({
  server: {
    handlers: answered({
      POST: (call) => call.json(call.console.schedules.delete(call.param("schedule", PAGE))),
    }),
  },
})
