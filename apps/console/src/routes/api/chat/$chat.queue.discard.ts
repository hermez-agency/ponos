import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { chatOf } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/queue/discard")({
  server: {
    handlers: answered({
      POST: (call) => call.json(chatOf(call).discard()),
    }),
  },
})
