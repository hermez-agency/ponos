import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { finish } from "../../../server/setup.ts"

export const Route = createFileRoute("/api/setup/done")({
  server: {
    handlers: answered({
      POST: (call) => call.json(finish(call.console)),
    }),
  },
})
