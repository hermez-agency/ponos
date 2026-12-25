import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../server/answers.ts"
import { projectBrief } from "../../../server/projects.ts"

export const Route = createFileRoute("/api/projects/$project/brief")({
  server: {
    handlers: answered({
      GET: (call) => call.json(projectBrief(call.console, call.param("project", PAGE))),
    }),
  },
})
