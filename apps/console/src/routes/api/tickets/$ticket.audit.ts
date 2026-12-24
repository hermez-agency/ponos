import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/tickets/$ticket/audit")({
  server: {
    handlers: answered({ GET: (call) => call.json({ entries: call.console.accounts.journal(call.ticket()) }) }),
  },
})
