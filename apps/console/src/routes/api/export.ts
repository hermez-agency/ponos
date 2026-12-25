import { exportPonos } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { version } from "../../../package.json"
import { answered, TEXTS } from "../../server/answers.ts"
import { transferDesk } from "../../server/transfer.ts"

/** The categories to export; none said is every one ticked by default. */
const ASKED = z.object({ categories: TEXTS.nullish() })

/** This Ponos in one archive, without any value of the vault. */
export const Route = createFileRoute("/api/export")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { categories } = await call.body(ASKED)
        const { archive, name } = exportPonos(transferDesk(call.console, version), categories)
        return new Response(new Uint8Array(archive), {
          headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"` },
        })
      },
    }),
  },
})
