import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** Who this browser is signed in as: the token is the machine's own, an admin without a name. */
export const Route = createFileRoute("/api/me")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { account, role } = call.asking
        const { email, name, id } = account ?? { email: "", name: "", id: 0 }
        return call.json({ email, name, role, owner: id === 0, shared: call.console.accounts.shared() })
      },
    }),
  },
})
