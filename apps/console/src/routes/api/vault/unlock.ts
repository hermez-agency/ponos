import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField, violation } from "../../../server/answers.ts"
import { unlocked, unproven } from "../../../server/proof.ts"

/** The console's password, or its token on a console opened with it alone. */
const Unlock = z.looseObject({ password: textField("") })

export const Route = createFileRoute("/api/vault/unlock")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { password } = await call.body(Unlock)
        const error = "type the console's password to unlock the vault"
        if (!password) return call.json({ error, violations: [violation("password", "the password")] }, 400)
        return unproven(call, password) ?? call.json(unlocked(call))
      },
    }),
  },
})
