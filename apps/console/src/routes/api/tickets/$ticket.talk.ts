import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { talkOf, tell } from "../../../server/discussion.ts"

const Spoken = z.looseObject({ text: textField(""), mode: textField("") })

export const Route = createFileRoute("/api/tickets/$ticket/talk")({
  server: {
    handlers: answered({
      GET: (call) => call.json(talkOf(call.console, call.ticket())),
      POST: async (call) => {
        const id = call.ticket()
        const { text, mode } = await call.body(Spoken)
        const told = await tell(call.console, id, { text, mode, who: call.signed() })
        call.done(id, "told")
        return call.json(told)
      },
    }),
  },
})
