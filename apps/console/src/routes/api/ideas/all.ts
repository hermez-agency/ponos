import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/ideas/all")({
  server: {
    handlers: answered({
      // `scope=all` is every project's and the workspace's together.
      GET: (call) => call.json(call.console.ideas.every(call.query("scope") === "all" ? null : call.query("project"))),
    }),
  },
})
