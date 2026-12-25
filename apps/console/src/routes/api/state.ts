import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { runnerState } from "../../server/runner-state.ts"

export const Route = createFileRoute("/api/state")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await runnerState(call.console, !call.asking.outside())),
    }),
  },
})
