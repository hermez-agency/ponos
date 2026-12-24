import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../../server/answers.ts"

export const Route = createFileRoute("/api/ideas/$number/")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await call.console.ideas.edit(Number(call.param("number", /\d+/)), await call.body(FIELDS))),
    }),
  },
})
