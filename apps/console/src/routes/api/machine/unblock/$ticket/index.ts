import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../../../server/answers.ts"
import { unblock } from "../../../../../server/machine/unblocking.ts"

const Asked = z.looseObject({ code: textField("") })

/** « Unblock on the machine »: the ticket's profile opened at the page that stopped it. */
export const Route = createFileRoute("/api/machine/unblock/$ticket/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.ticket()
        const opened = await unblock(call.console, call.asking, id, (await call.body(Asked)).code)
        call.done(id, "unblocking", opened.profile)
        return call.json(opened)
      },
    }),
  },
})
