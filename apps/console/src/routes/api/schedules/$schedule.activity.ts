import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/schedules/$schedule/activity")({
  server: {
    handlers: answered({
      GET: (call) => call.json(call.console.schedules.activity(call.param("schedule", PAGE))),
    }),
  },
})
