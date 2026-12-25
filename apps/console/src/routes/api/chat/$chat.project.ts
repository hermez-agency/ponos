import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { knownChat } from "../../../server/chat/asked.ts"

export const Route = createFileRoute("/api/chat/$chat/project")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { project } = await call.body(z.object({ project: textField("") }))
        return call.json(knownChat(call).link(project))
      },
    }),
  },
})
