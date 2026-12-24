import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { unlocked } from "../../../server/proof.ts"

export const Route = createFileRoute("/api/vault/lock")({
  server: {
    handlers: answered({
      POST: (call) => {
        call.console.sessions.forget(call.asking.presented().offered)
        return call.json(unlocked(call))
      },
    }),
  },
})
