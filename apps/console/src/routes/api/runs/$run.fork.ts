import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, integer, textField } from "../../../server/answers.ts"
import { forkRun } from "../../../server/journals.ts"

const Branch = z.looseObject({ position: integer().default(0), text: textField("") })

export const Route = createFileRoute("/api/runs/$run/fork")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const run = Number(call.param("run", /\d+/))
        const { position, text } = await call.body(Branch)
        const forked = await forkRun(call.console, run, position, text)
        call.done(forked.ticket, "forked", `#${run} @ ${position}`)
        return call.json(forked)
      },
    }),
  },
})
