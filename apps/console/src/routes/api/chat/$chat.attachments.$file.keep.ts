import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { CHAT, chatOf } from "../../../server/chat/asked.ts"
import { libraryFileView, libraryView } from "../../../server/views.ts"

/** Keep a file dropped in a conversation in the library, where it does not expire. */
export const Route = createFileRoute("/api/chat/$chat/attachments/$file/keep")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { config, hub, library } = call.console
        const { name, path } = chatOf(call).attachment(call.param("file", CHAT))
        const kept = await library.keepFile(path, name, config.web.library_max_mb * 1024 * 1024)
        hub.publish("library", { id: kept.id })
        return call.json({ ...libraryView(call.console), kept: libraryFileView(call.console, kept) })
      },
    }),
  },
})
