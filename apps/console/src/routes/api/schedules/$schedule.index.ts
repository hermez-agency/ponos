import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, PAGE } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/schedules/$schedule/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(call.console.schedules.one(call.param("schedule", PAGE))),
      POST: async (call) => {
        const id = call.param("schedule", PAGE)
        return call.json(call.console.schedules.save(id, await call.body(FIELDS)))
      },
    }),
  },
})
