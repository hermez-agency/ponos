import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { chatOf } from "../../../server/chat/asked.ts"

/** One file for the message being written, as the raw body of the request: streamed to the disk, never held. */
export const Route = createFileRoute("/api/chat/$chat/attachments/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const length = Number(call.request.headers.get("Content-Length") ?? 0) || 0
        return call.json(await chatOf(call).attach(call.query("name"), call.request.body ?? [], length))
      },
    }),
  },
})
