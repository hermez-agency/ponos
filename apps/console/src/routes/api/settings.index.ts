import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../server/answers.ts"
import { saveSettings, settingsView } from "../../server/settings.ts"

export const Route = createFileRoute("/api/settings/")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await settingsView(call.console)),
      POST: async (call) => call.json(await saveSettings(call.console, await call.body(FIELDS))),
    }),
  },
})
