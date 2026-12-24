import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/schedules/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(call.console.schedules.all()),
      POST: async (call) => call.json(call.console.schedules.create(await call.body(FIELDS))),
    }),
  },
})
