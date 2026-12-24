import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/ideas/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(call.console.ideas.proposed(call.query("project"))),
      POST: async (call) => call.json(await call.console.ideas.create(await call.body(FIELDS))),
    }),
  },
})
