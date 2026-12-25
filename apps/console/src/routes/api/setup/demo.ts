import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { demoState, playDemo } from "../../../server/setup.ts"

/** The demonstration ticket: written and started, then where it stands. */
export const Route = createFileRoute("/api/setup/demo")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await demoState(call.console, call.query("id"))),
      POST: async (call) => call.json(playDemo(call.console, await call.body(FIELDS))),
    }),
  },
})
