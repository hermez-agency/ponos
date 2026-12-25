import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"
import { saveToken } from "../../../server/github.ts"

export const Route = createFileRoute("/api/github/token/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { token } = await call.body(FIELDS)
        return call.json(await saveToken(call.console, text(token)))
      },
    }),
  },
})
