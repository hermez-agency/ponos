import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../../server/answers.ts"

export const Route = createFileRoute("/api/ideas/$number/$action")({
  server: {
    handlers: answered({
      POST: (call) => {
        const id = Number(call.param("number", /\d+/))
        const { ideas } = call.console
        const action = call.param("action", /keep|discard|reopen|ticket/)
        if (action === "ticket") return call.json(ideas.ticket(id))
        if (action === "reopen") return call.json(ideas.reopen(id))
        return call.json(ideas.mark(id, action === "keep" ? "kept" : "discarded"))
      },
    }),
  },
})
