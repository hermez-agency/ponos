import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, flag } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/tickets/$ticket/launch")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const { force } = await call.body(z.looseObject({ force: flag(false) }))
        const launched = await call.console.tickets.launch(id, force)
        if (launched.status === "started") call.done(id, "launched", force ? "forced" : "")
        return call.json(launched)
      },
    }),
  },
})
