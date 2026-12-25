import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { ENDPOINT } from "../../../server/push.ts"

export const Route = createFileRoute("/api/push/test")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { endpoint } = await call.body(ENDPOINT)
        return call.json(await call.console.daemon.tryPush(endpoint))
      },
    }),
  },
})
