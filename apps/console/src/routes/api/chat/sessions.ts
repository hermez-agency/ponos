import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/chat/sessions")({
  server: {
    handlers: answered({
      GET: (call) => call.json({ sessions: call.console.chats.sessions(call.query("q")) }),
    }),
  },
})
