import { activity, ACTIVITY_PAGE } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** The journal of activities, newest first: `type` is a comma-separated list of kinds. */
export const Route = createFileRoute("/api/activity")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { board, vault } = call.console
        const asked = {
          project: call.query("project"),
          types: call.query("type").split(",").map((type) => type.trim()),
          since: call.query("since"),
          until: call.query("until"),
          page: call.number("page", 1),
          perPage: call.number("per_page", ACTIVITY_PAGE),
        }
        return call.json(activity(board, vault, asked))
      },
    }),
  },
})
