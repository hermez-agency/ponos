import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { installed } from "../../../server/github.ts"

/** Where GitHub sends the browser once the app is installed. It writes nothing. */
export const Route = createFileRoute("/api/github/installed")({
  server: {
    handlers: answered({
      GET: (call) => installed(call.console, call.query("setup_action"), call.query("state")),
    }),
  },
})
