import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { haltView } from "../../../server/halting.ts"

/** Whether Ponos is paused, since when, by whom, until when, and how many ready tickets wait. */
export const Route = createFileRoute("/api/runner/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(haltView(call.console)),
    }),
  },
})
