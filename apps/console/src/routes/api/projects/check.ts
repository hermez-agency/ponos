import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { checkedProject } from "../../../server/project-new.ts"

/** What a repository and a folder turn out to be, as the form is filled in. */
export const Route = createFileRoute("/api/projects/check")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await checkedProject(call.console, { repository: call.query("repository"), path: call.query("path") })),
    }),
  },
})
