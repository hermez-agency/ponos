import { recentNotifications } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/notifications/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(recentNotifications(call.console.board)),
    }),
  },
})
