import { casefold } from "@ponos/core"
import { RESERVED_VARIABLES } from "@ponos/core/agent"
import { EVERY } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField, TEXTS } from "../../../server/answers.ts"
import { byName } from "../../../server/folder.ts"
import { by, SECRETS, unlocked, unproven, valuesOf } from "../../../server/proof.ts"

const NewEntry = z.looseObject({
  ...SECRETS,
  name: textField(""),
  kind: textField("token"),
  /** Left out, every project, those added later too; given, as given: none is none. */
  projects: TEXTS.nullish(),
  description: textField(""),
  expires: textField(""),
  url: textField(""),
})

/** The vault's entries, never a value, and whether this browser has it open. */
export const Route = createFileRoute("/api/vault/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { vault } = call.console
        const names = [...new Set(call.console.projects().map(({ name }) => name))]
        return call.json({
          entries: vault.entries(),
          key: vault.keys.whereabouts(),
          projects: names.toSorted((one, other) => byName(casefold(one), casefold(other))),
          reserved: [...RESERVED_VARIABLES].toSorted(),
          ...unlocked(call),
        })
      },
      POST: async (call) => {
        const given = await call.body(NewEntry)
        const { name, kind, description, expires, url } = given
        const entry = { name, kind, description, expires, url, projects: given.projects ?? [EVERY] }
        return unproven(call, given.confirm) ?? call.json(call.console.vault.create({ ...entry, values: valuesOf(call, given) }, by(call)))
      },
    }),
  },
})
