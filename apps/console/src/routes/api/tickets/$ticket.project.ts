import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"

/** Another project, a name or an id — and, with `ready`, the ticket run again. */
export const Route = createFileRoute("/api/tickets/$ticket/project")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(FIELDS)
        const done = call.console.tickets.setProject(id, text(given["project"]), Boolean(given["ready"]))
        call.done(id, "project", done.project_name)
        return call.json(done)
      },
    }),
  },
})
