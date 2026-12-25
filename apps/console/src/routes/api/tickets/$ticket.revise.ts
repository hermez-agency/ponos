import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { revise } from "../../../server/discussion.ts"

export const Route = createFileRoute("/api/tickets/$ticket/revise")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const { text } = await call.body(z.looseObject({ text: textField("") }))
        const revised = await revise(call.console, id, { text, who: call.signed() })
        call.done(id, "revise")
        return call.json(revised)
      },
    }),
  },
})
