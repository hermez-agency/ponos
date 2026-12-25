import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { githubStatus } from "../../../server/github.ts"

/** What connects this machine to GitHub: its apps, and the token it was given. */
export const Route = createFileRoute("/api/github/")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await githubStatus(call.console)),
    }),
  },
})
