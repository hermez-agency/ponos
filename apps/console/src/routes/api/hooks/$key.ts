import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { receive } from "../../../server/hooks.ts"

export const Route = createFileRoute("/api/hooks/$key")({
  server: {
    handlers: answered({
      POST: (call) => receive(call, call.param("key")),
    }),
  },
})
