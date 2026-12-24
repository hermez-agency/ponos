import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { resumeRunner } from "../../../server/halting.ts"

export const Route = createFileRoute("/api/runner/resume")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await resumeRunner(call.console)),
    }),
  },
})
