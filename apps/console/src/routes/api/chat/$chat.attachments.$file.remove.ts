import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { CHAT, chatOf } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/attachments/$file/remove")({
  server: {
    handlers: answered({
      POST: (call) => call.json(chatOf(call).detach(call.param("file", CHAT))),
    }),
  },
})
