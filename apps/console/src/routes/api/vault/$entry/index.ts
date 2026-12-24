import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, optionalText, textField, TEXTS } from "../../../../server/answers.ts"
import { by, SECRETS, unproven, valuesOf } from "../../../../server/proof.ts"

const Change = z.looseObject({
  ...SECRETS,
  projects: TEXTS.nullish(),
  description: optionalText(),
  expires: optionalText(),
  url: optionalText(),
})
const Revoke = z.looseObject({ confirm: textField("") })

export const Route = createFileRoute("/api/vault/$entry/")({
  server: {
    handlers: answered({
      PUT: async (call) => {
        const given = await call.body(Change)
        const refusal = unproven(call, given.confirm)
        if (refusal) return refusal
        const { projects, description, expires, url } = given
        const values = valuesOf(call, given)
        const change = {
          ...(Object.keys(values).length > 0 && { values }),
          ...(projects && { projects }),
          ...(typeof description === "string" && { description }),
          ...(typeof expires === "string" && { expires }),
          ...(typeof url === "string" && { url }),
        }
        return call.json(call.console.vault.change(call.param("entry"), change, by(call)))
      },
      DELETE: async (call) => {
        const { confirm } = await call.body(Revoke)
        return unproven(call, confirm) ?? call.json(call.console.vault.revoke(call.param("entry"), by(call)))
      },
    }),
  },
})
