import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { ticketView } from "../../../server/ticket.ts"

export const Route = createFileRoute("/api/tickets/$ticket/")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await ticketView(call.console, call.ticket())),
    }),
  },
})
