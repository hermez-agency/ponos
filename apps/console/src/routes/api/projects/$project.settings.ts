import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, PAGE } from "../../../server/answers.ts"
import { projectSettingsView, saveProjectSettings } from "../../../server/project-settings.ts"

export const Route = createFileRoute("/api/projects/$project/settings")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await projectSettingsView(call.console, call.param("project", PAGE))),
      POST: async (call) => call.json(await saveProjectSettings(call.console, call.param("project", PAGE), await call.body(FIELDS))),
    }),
  },
})
