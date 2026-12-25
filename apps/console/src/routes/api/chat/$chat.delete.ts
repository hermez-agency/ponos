import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { CHAT } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/delete")({
  server: {
    handlers: answered({
      POST: (call) => call.json(call.console.chats.delete(call.param("chat", CHAT))),
    }),
  },
})
