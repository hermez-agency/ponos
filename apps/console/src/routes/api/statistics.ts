import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { figures } from "../../server/statistics.ts"

export const Route = createFileRoute("/api/statistics")({
  server: {
    handlers: answered({
      GET: (call) => {
        const asked = { from: call.query("from"), to: call.query("to"), project: call.query("project") }
        return call.json(figures(call.console, asked))
      },
    }),
  },
})
