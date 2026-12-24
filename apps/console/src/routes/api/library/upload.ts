import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { libraryFileView, libraryView } from "../../../server/views.ts"

/** One file for the library, as the raw body of the request; `tags` and `projects` are lists between commas. */
export const Route = createFileRoute("/api/library/upload")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { library, hub, config } = call.console
        const length = Number(call.request.headers.get("Content-Length") ?? 0) || 0
        const details = {
          description: call.query("description"),
          tags: call.query("tags"),
          projects: call.query("projects").split(","),
        }
        const limit = config.web.library_max_mb * 1024 * 1024
        const kept = await library.save(call.query("name"), call.request.body ?? [], length, limit, details)
        hub.publish("library", { id: kept.id })
        return call.json({ ...libraryView(call.console), kept: libraryFileView(call.console, kept) })
      },
    }),
  },
})
