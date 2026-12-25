import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { forgetToken } from "../../../server/github.ts"

export const Route = createFileRoute("/api/github/token/forget")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await forgetToken(call.console)),
    }),
  },
})
