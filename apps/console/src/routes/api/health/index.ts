import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

/** What is wrong with the installation; `fresh` checks again rather than answer with what is held. */
export const Route = createFileRoute("/api/health/")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await call.console.health.report(call.flag("fresh"))),
    }),
  },
})
