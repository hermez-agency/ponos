import { Memories } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../../server/answers.ts"
import { decideMemory, memoriesView, memoryScope } from "../../../../server/views.ts"

export const Route = createFileRoute("/api/memories/$identifier/")({
  server: {
    handlers: answered({
      PUT: async (call) => {
        const id = call.id("identifier")
        const { text, kind, scope } = await call.body(FIELDS)
        new Memories(call.console.board).edit(id, {
          ...(typeof text === "string" && { text }),
          ...(typeof kind === "string" && { kind }),
          ...(scope !== undefined && scope !== null && { scope: memoryScope(scope) }),
        })
        call.console.hub.publish("memory", { id })
        return call.json(memoriesView(call.console))
      },
      DELETE: (call) => call.json(decideMemory(call.console, call.id("identifier"), "delete")),
    }),
  },
})
