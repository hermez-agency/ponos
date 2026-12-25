import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/chat/models")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await call.console.chats.models(call.query("id"))),
    }),
  },
})
