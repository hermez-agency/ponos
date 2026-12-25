import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { chatOf } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/model")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { model } = await call.body(z.object({ model: textField("") }))
        return call.json(chatOf(call).choose(model))
      },
    }),
  },
})
