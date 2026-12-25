import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { subscribed, SUBSCRIBED } from "../../../server/push.ts"

export const Route = createFileRoute("/api/push/subscribe")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const given = await call.body(SUBSCRIBED)
        return call.json(subscribed(call.console, given, call.asking.account?.email ?? ""))
      },
    }),
  },
})
