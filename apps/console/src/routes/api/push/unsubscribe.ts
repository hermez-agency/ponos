import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { ENDPOINT, unsubscribed } from "../../../server/push.ts"

export const Route = createFileRoute("/api/push/unsubscribe")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { endpoint } = await call.body(ENDPOINT)
        return call.json(unsubscribed(call.console, endpoint))
      },
    }),
  },
})
