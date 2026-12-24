import { transitionsOf } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

/** The executions of the ticket's « On » prompt, the latest first. */
export const Route = createFileRoute("/api/tickets/$ticket/transitions")({
  server: {
    handlers: answered({
      GET: (call) => call.json({ transitions: transitionsOf(call.console.board, call.ticket()) }),
    }),
  },
})
