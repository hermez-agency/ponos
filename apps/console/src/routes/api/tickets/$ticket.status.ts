import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, optionalText, textField } from "../../../server/answers.ts"

/** `from` is the column the page saw the ticket in: a move from a board out of date is refused rather than applied. */
const Move = z.looseObject({ column: textField(""), from: optionalText() })

export const Route = createFileRoute("/api/tickets/$ticket/status")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const { column, from } = await call.body(Move)
        const moved = await call.console.tickets.setStatus(id, column, from)
        call.done(id, "moved", column)
        return call.json(moved)
      },
    }),
  },
})
