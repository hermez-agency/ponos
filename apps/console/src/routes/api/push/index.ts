import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { pushView } from "../../../server/push.ts"

export const Route = createFileRoute("/api/push/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(pushView(call.console)),
    }),
  },
})
