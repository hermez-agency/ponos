import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { saveChannels } from "../../../server/setup.ts"

export const Route = createFileRoute("/api/setup/channels")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await saveChannels(call.console, await call.body(FIELDS))),
    }),
  },
})
