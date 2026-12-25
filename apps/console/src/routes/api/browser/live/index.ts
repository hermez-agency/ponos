import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../../server/answers.ts"
import { openBrowser } from "../../../../server/browser.ts"

export const Route = createFileRoute("/api/browser/live/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { project, url } = await call.body(z.object({ project: textField(""), url: textField("") }))
        return call.json(await openBrowser(call.console, project, url))
      },
    }),
  },
})
