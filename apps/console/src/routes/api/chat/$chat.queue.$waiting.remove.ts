import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { CHAT, chatOf } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/queue/$waiting/remove")({
  server: {
    handlers: answered({
      POST: (call) => call.json(chatOf(call).unqueue(call.param("waiting", CHAT))),
    }),
  },
})
