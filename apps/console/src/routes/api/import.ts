import { importPonos, readExport } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { version } from "../../../package.json"
import { answered } from "../../server/answers.ts"
import { archiveOf, tellImported, transferDesk } from "../../server/transfer.ts"

/**
 * An export, as the raw body: its preview, or — `apply` — its import. The archive is sent
 * again for the import rather than kept between the two: nothing of it stays on this machine
 * but what is imported. `categories` is a comma list, every one the archive holds when empty.
 */
export const Route = createFileRoute("/api/import")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const [apply, confirmed] = [call.flag("apply"), call.flag("confirm")]
        const asked = call.query("categories").split(",").filter((part) => part.trim())
        const desk = transferDesk(call.console, version)
        const archive = readExport(await archiveOf(call.request), desk.version)
        const mode = call.query("mode") || "merge"
        const said = importPonos(desk, archive, { categories: asked.length > 0 ? asked : null, mode, apply, confirmed })
        if (apply) tellImported(call.console)
        return call.json(said)
      },
    }),
  },
})
