import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, PAGE } from "../../../server/answers.ts"
import { deleteProject } from "../../../server/removal.ts"

export const Route = createFileRoute("/api/projects/$project/delete")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await deleteProject(call.console, call.param("project", PAGE), await call.body(FIELDS))),
    }),
  },
})
