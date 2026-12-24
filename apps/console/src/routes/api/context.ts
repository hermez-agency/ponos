import { CONTEXT_PAGE } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** What reaches every ticket before the ticket itself does: the text a session is told. */
export const Route = createFileRoute("/api/context")({
  server: {
    handlers: answered({
      GET: (call) => call.json({ text: call.console.pages.context(), page: CONTEXT_PAGE, editable: true }),
    }),
  },
})
