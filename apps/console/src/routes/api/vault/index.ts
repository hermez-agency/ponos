import { casefold } from "@ponos/core"
import { RESERVED_VARIABLES } from "@ponos/core/agent"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { byName } from "../../../server/folder.ts"
import { UNLOCKED_FOR } from "../../../server/sessions.ts"

/** The vault's entries, never a value, and whether this browser has it open. */
export const Route = createFileRoute("/api/vault/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { vault, sessions } = call.console
        const names = [...new Set(call.console.projects().map(({ name }) => name))]
        return call.json({
          entries: vault.entries(),
          key: vault.keys.whereabouts(),
          projects: names.toSorted((one, other) => byName(casefold(one), casefold(other))),
          reserved: [...RESERVED_VARIABLES].toSorted(),
          proven: sessions.proven(call.asking.presented().offered),
          relocks_after: UNLOCKED_FOR,
        })
      },
    }),
  },
})
