import { createFileRoute } from "@tanstack/react-router"

import { answered, Refusal } from "../../../server/answers.ts"
import { stepsOf } from "../../../server/journals.ts"

export const Route = createFileRoute("/api/runs/$run/steps")({
  server: {
    handlers: answered({
      GET: (call) => {
        const [before, after, limit] = ["before", "after", "limit"].map((name) => Number(call.query(name) || 0))
        if (![before, after, limit].every(Number.isInteger)) throw new Refusal(400, "before, after and limit are numbers")
        const page = { before: before ?? 0, after: after ?? 0, ...(limit && { limit }) }
        return call.json(stepsOf(call.console, Number(call.param("run", /\d+/)), page))
      },
    }),
  },
})
