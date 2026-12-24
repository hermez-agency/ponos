import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

const Text = z.looseObject({ text: textField("") })

/** A new version of the ticket's result, written by hand. */
export const Route = createFileRoute("/api/tickets/$ticket/result")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const { text } = await call.body(Text)
        const done = call.console.tickets.setResult(id, text, call.asking.account?.name ?? "")
        call.done(id, "result")
        return call.json(done)
      },
    }),
  },
})
