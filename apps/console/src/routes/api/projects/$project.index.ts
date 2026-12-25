import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, PAGE } from "../../../server/answers.ts"
import { projectView, saveProject } from "../../../server/projects.ts"

export const Route = createFileRoute("/api/projects/$project/")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await projectView(call.console, call.param("project", PAGE))),
      POST: async (call) => call.json(await saveProject(call.console, call.param("project", PAGE), await call.body(FIELDS))),
    }),
  },
})
