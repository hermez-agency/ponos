import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, PAGE } from "../../../server/answers.ts"
import { projectNotes, saveProjectNotes } from "../../../server/project-settings.ts"

export const Route = createFileRoute("/api/projects/$project/notes")({
  server: {
    handlers: answered({
      GET: (call) => call.json(projectNotes(call.console, call.param("project", PAGE))),
      POST: async (call) => call.json(saveProjectNotes(call.console, call.param("project", PAGE), await call.body(FIELDS))),
    }),
  },
})
