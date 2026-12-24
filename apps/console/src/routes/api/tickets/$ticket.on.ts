import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

const On = z.looseObject({ on: textField("") })

export const Route = createFileRoute("/api/tickets/$ticket/on")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const given = await call.body(On)
        const done = call.console.tickets.setOn(id, given.on)
        call.done(id, "on", given.on)
        return call.json(done)
      },
    }),
  },
})
