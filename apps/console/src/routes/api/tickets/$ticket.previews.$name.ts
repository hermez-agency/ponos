import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { ticketPreview } from "../../../server/files.ts"

export const Route = createFileRoute("/api/tickets/$ticket/previews/$name")({
  server: {
    handlers: answered({
      GET: (call) => ticketPreview(call.console, call.ticket(), call.param("name", /[\p{L}\p{N}_.-]+/u)),
    }),
  },
})
