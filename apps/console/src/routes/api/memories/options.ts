import { Memories } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { memoriesView } from "../../../server/views.ts"

export const Route = createFileRoute("/api/memories/options")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const on = (await call.body(FIELDS))["auto_accept"] === true
        new Memories(call.console.board).autoAccept = on
        call.console.hub.publish("memory", { auto_accept: on })
        return call.json(memoriesView(call.console))
      },
    }),
  },
})
