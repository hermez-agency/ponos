import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../../server/answers.ts"

export const Route = createFileRoute("/api/vault/$entry/history")({
  server: {
    handlers: answered({ GET: (call) => call.json({ entries: call.console.vault.history(call.param("entry")) }) }),
  },
})
