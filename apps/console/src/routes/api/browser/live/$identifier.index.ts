import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../../server/answers.ts"
import { actInBrowser, ACTION } from "../../../../server/browser.ts"

export const Route = createFileRoute("/api/browser/live/$identifier/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.param("identifier")
        return call.json(actInBrowser(call.console, id, await call.body(ACTION)))
      },
    }),
  },
})
