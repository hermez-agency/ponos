import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { saveProvider } from "../../../server/setup.ts"

export const Route = createFileRoute("/api/setup/provider")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await saveProvider(call.console, await call.body(FIELDS))),
    }),
  },
})
