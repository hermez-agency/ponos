import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/invitations/$number/delete")({
  server: {
    handlers: answered({
      POST: (call) => {
        call.console.accounts.withdraw(Number(call.param("number", /\d+/)))
        return call.json({ ok: true })
      },
    }),
  },
})
