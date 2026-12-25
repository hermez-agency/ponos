import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { resetBrowser } from "../../../server/browser.ts"

export const Route = createFileRoute("/api/browser/reset")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { project } = await call.body(z.object({ project: textField("") }))
        return call.json(await resetBrowser(call.console, project))
      },
    }),
  },
})
