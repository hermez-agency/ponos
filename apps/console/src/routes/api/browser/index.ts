import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { browserView } from "../../../server/browser.ts"

export const Route = createFileRoute("/api/browser/")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await browserView(call.console)),
    }),
  },
})
