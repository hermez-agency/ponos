import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField, TEXTS } from "../../../server/answers.ts"
import { chatOf } from "../../../server/chat/asked.ts"

/** One conversation: what was said in it and where it stands, blank when nothing was; and a message to it. */
export const Route = createFileRoute("/api/chat/$chat/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const chat = chatOf(call)
        return call.json({ messages: chat.messages, ...chat.state() })
      },
      POST: async (call) => {
        const chat = chatOf(call)
        const { text, attachments } = await call.body(z.object({ text: textField(""), attachments: TEXTS.nullish() }))
        return call.json(await chat.send({ text, attachments: attachments ?? [] }))
      },
    }),
  },
})
