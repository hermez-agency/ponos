import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

const Invite = z.looseObject({ role: textField("member") })

/** Draw a link for one account: given here once, kept only as its digest. */
export const Route = createFileRoute("/api/invitations/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { role } = await call.body(Invite)
        const { code, invitation } = call.console.accounts.invite(role, call.asking.account?.name)
        return call.json({ link: `${call.asking.base()}/invite?code=${code}`, invitation })
      },
    }),
  },
})
