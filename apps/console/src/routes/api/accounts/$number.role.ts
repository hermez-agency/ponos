import { shownAccount } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

const Role = z.looseObject({ role: textField("") })

export const Route = createFileRoute("/api/accounts/$number/role")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = Number(call.param("number", /\d+/))
        const { role } = await call.body(Role)
        return call.json(shownAccount(call.console.accounts.setRole(id, role)))
      },
    }),
  },
})
