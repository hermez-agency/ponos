import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/ideas/unscored")({
  server: {
    handlers: answered({
      GET: (call) => call.json(call.console.ideas.unscored(call.query("scope") === "all" ? null : call.query("project"))),
    }),
  },
})
