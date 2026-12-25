import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { openDoor } from "../../../server/machine/open.ts"

const Asked = z.looseObject({ door: textField(""), code: textField(""), profile: textField("") })

/** A door confirmed: written down, and a pass for its WebSocket. */
export const Route = createFileRoute("/api/machine/open")({
  server: {
    handlers: answered({
      POST: async (call) => call.json({ pass: await openDoor(call.console, call.asking, await call.body(Asked)) }),
    }),
  },
})
