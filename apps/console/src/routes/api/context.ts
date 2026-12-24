import { trim } from "@ponos/core"
import { CONTEXT_PAGE } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../server/answers.ts"

const Text = z.looseObject({ text: textField("") })

/** What reaches every ticket before the ticket itself does: the text a session is told. */
export const Route = createFileRoute("/api/context")({
  server: {
    handlers: answered({
      GET: (call) => call.json({ text: call.console.pages.context(), page: CONTEXT_PAGE, editable: true }),
      POST: async (call) => {
        const { text } = await call.body(Text)
        call.console.pages.setContext(text)
        call.console.hub.publish("context", { saved: true })
        return call.json({ ok: true, text: trim(text) })
      },
    }),
  },
})
