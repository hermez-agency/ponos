import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

/** The conversation spoken in last: where a browser that follows none starts. */
export const Route = createFileRoute("/api/chat/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const chat = call.console.chats.latest()
        return call.json({ messages: chat.messages, ...chat.state() })
      },
    }),
  },
})
