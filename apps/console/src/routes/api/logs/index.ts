import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { sessionLogs } from "../../../server/journals.ts"

export const Route = createFileRoute("/api/logs/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(sessionLogs(call.console, call.query("ticket"))),
    }),
  },
})
