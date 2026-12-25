import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { connect } from "../../../server/github.ts"

const ORIGIN = "Input should be 'setup' or 'settings'"
const TRIP = z.object({ organisation: textField(""), origin: z.enum(["setup", "settings"], ORIGIN).default("settings") })

export const Route = createFileRoute("/api/github/connect")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { organisation, origin } = await call.body(TRIP)
        return call.json(await connect(call.console, call.asking.base(), organisation, origin))
      },
    }),
  },
})
