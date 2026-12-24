import { shownAccount } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

/** An account gone, and every browser signed into it with it. */
export const Route = createFileRoute("/api/accounts/$number/delete")({
  server: {
    handlers: answered({
      POST: (call) => call.json(shownAccount(call.console.accounts.remove(Number(call.param("number", /\d+/))))),
    }),
  },
})
