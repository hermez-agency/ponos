import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { sessionLog } from "../../../server/journals.ts"

export const Route = createFileRoute("/api/logs/$name")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await sessionLog(call.console, call.param("name", /[\p{L}\p{N}_.-]+/u))),
    }),
  },
})
