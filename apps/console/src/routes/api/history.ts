import { lastOutcomes } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** What became of the last tickets, the newest first. */
export const Route = createFileRoute("/api/history")({
  server: {
    handlers: answered({
      GET: (call) => call.json({ entries: lastOutcomes(call.console.board, 30).toReversed() }),
    }),
  },
})
