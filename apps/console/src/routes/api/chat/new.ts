import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

/** A conversation nobody has spoken in, on the model of the one the page leaves. */
export const Route = createFileRoute("/api/chat/new")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { like } = await call.body(z.object({ like: textField("") }))
        return call.json(call.console.chats.create(like).state())
      },
    }),
  },
})
