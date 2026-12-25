import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../../server/answers.ts"
import { browserScreen } from "../../../../server/browser.ts"

export const Route = createFileRoute("/api/browser/live/$identifier/screen")({
  server: {
    handlers: answered({
      GET: (call) => browserScreen(call.console, call.param("identifier")),
    }),
  },
})
