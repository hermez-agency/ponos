import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { CHAT, chatOf } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/queue/$waiting/edit")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const chat = chatOf(call)
        const { text } = await call.body(z.object({ text: textField("") }))
        return call.json(chat.amend(call.param("waiting", CHAT), text))
      },
    }),
  },
})
