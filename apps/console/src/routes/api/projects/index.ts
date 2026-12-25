import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { createProject } from "../../../server/project-new.ts"
import { projectList } from "../../../server/projects.ts"

/** Every project, by name; or a new one, refused under the field that is wrong. */
export const Route = createFileRoute("/api/projects/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(projectList(call.console)),
      POST: async (call) => call.json(await createProject(call.console, await call.body(FIELDS))),
    }),
  },
})
