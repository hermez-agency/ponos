import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { memoriesView } from "../../server/views.ts"

export const Route = createFileRoute("/api/memories")({
  server: {
    handlers: answered({
      GET: (call) => {
        const [scope, kind] = [call.query("scope"), call.query("kind")]
        const [status, search] = [call.query("status"), call.query("search")]
        return call.json(memoriesView(call.console, { scope, kind, status, search }))
      },
    }),
  },
})
