import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, refused, text } from "../../../server/answers.ts"
import { by, unproven } from "../../../server/proof.ts"

/** One fix a check offered, and the installation checked again. */
export const Route = createFileRoute("/api/health/fix")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const given = await call.body(FIELDS)
        const [action, target] = [text(given["action"]), text(given["target"])]
        // A write to the vault like the page's: it is open for this browser, or nothing is done.
        const locked = action === "vault_every_project" ? unproven(call, "") : null
        if (locked) return locked
        if (given["confirmed"] !== true) return refused(400, "a fix is made only once it is confirmed")
        return call.json(await call.console.health.fix({ action, target, by: by(call) }))
      },
    }),
  },
})
