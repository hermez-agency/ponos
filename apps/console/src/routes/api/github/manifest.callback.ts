import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { returned } from "../../../server/github.ts"

/** Where GitHub sends the browser with the app it made: its `state` is the lock. */
export const Route = createFileRoute("/api/github/manifest/callback")({
  server: {
    handlers: answered({
      GET: (call) => returned(call.console, call.query("code"), call.query("state")),
    }),
  },
})
