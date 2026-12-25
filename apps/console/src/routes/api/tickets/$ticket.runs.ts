import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { ticketRuns } from "../../../server/journals.ts"

export const Route = createFileRoute("/api/tickets/$ticket/runs")({
  server: {
    handlers: answered({
      GET: (call) => call.json(ticketRuns(call.console, call.ticket())),
    }),
  },
})
