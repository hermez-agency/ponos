import { ownerAccount, shownAccount } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

/** The console's own sign-in first, then every account, and the links not yet taken. */
export const Route = createFileRoute("/api/accounts/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { entry, accounts } = call.console
        const own = entry ? [ownerAccount(entry.email)] : []
        return call.json({ accounts: [...own, ...accounts.all()].map(shownAccount), invitations: accounts.invitations() })
      },
    }),
  },
})
