import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../../server/answers.ts"
import { decideMemory } from "../../../../server/views.ts"

/** A proposal accepted or refused, or a memory deleted. */
export const Route = createFileRoute("/api/memories/$identifier/$action")({
  server: {
    handlers: answered({
      POST: (call) => call.json(decideMemory(call.console, call.id("identifier"), call.param("action"))),
    }),
  },
})
