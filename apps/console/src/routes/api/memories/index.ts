import { Memories } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../server/answers.ts"
import { memoriesView, memoryScope } from "../../../server/views.ts"

export const Route = createFileRoute("/api/memories/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const [scope, kind] = [call.query("scope"), call.query("kind")]
        const [status, search] = [call.query("status"), call.query("search")]
        return call.json(memoriesView(call.console, { scope, kind, status, search }))
      },
      POST: async (call) => {
        const { board, hub } = call.console
        const given = await call.body(FIELDS)
        const { id } = new Memories(board).add({
          text: text(given["text"]),
          kind: text(given["kind"]) || "preference",
          scope: memoryScope(given["scope"]),
        })
        hub.publish("memory", { id })
        return call.json(memoriesView(call.console))
      },
    }),
  },
})
