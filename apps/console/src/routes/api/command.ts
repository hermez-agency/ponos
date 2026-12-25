import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../server/answers.ts"

export const Route = createFileRoute("/api/command")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { line } = await call.body(z.looseObject({ line: textField("") }))
        return call.json(call.console.commands.start(line))
      },
    }),
  },
})
