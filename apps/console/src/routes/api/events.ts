import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { eventStream } from "../../server/events.ts"

export const Route = createFileRoute("/api/events")({
  server: {
    handlers: answered({
      GET: eventStream,
    }),
  },
})
