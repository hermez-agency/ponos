import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/schedules/$schedule/launch")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await call.console.schedules.launch(call.param("schedule", PAGE))),
    }),
  },
})
