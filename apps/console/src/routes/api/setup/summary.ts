import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { summary } from "../../../server/setup.ts"

export const Route = createFileRoute("/api/setup/summary")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await summary(call.console)),
    }),
  },
})
