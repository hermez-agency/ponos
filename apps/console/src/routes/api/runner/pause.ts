import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { pauseRunner } from "../../../server/halting.ts"

const Halting = z.looseObject({
  /** `drain`: the sessions in flight finish; `now`: they are paused too. */
  mode: textField("drain"),
  /** When to resume on its own: ISO 8601, "+1h", "demain 9h"; empty, by hand. */
  until: textField(""),
})

export const Route = createFileRoute("/api/runner/pause")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { mode, until } = await call.body(Halting)
        return call.json(await pauseRunner(call.console, { mode, until, by: call.asking.account?.name ?? "console" }))
      },
    }),
  },
})
