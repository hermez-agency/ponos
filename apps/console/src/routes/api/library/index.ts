import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { libraryView } from "../../../server/views.ts"

/** The library; `project` keeps the files a session of that project is told. */
export const Route = createFileRoute("/api/library/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const asked = { project: call.query("project"), tag: call.query("tag"), search: call.query("search") }
        return call.json(libraryView(call.console, asked))
      },
    }),
  },
})
