import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { knownChat } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/rename")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { title } = await call.body(z.object({ title: textField("") }))
        return call.json(knownChat(call).rename(title))
      },
    }),
  },
})
