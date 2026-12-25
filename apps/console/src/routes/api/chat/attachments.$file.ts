import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { CHAT } from "../../../server/chat/asked.ts"
import { chatFile } from "../../../server/files.ts"

/** A file of a conversation, for its thumbnail. */
export const Route = createFileRoute("/api/chat/attachments/$file")({
  server: {
    handlers: answered({
      GET: (call) => chatFile(call.console, call.param("file", CHAT)),
    }),
  },
})
