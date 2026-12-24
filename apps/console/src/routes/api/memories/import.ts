import { Memories } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { assistantFolder, memoriesView } from "../../../server/views.ts"

/** The assistant's own memory files, read into the memory once each. */
export const Route = createFileRoute("/api/memories/import")({
  server: {
    handlers: answered({
      POST: (call) => {
        const imported = new Memories(call.console.board).importFiles(assistantFolder(call.console))
        call.console.hub.publish("memory", { imported })
        return call.json({ ...memoriesView(call.console), imported })
      },
    }),
  },
})
