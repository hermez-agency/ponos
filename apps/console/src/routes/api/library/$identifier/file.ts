import { createFileRoute } from "@tanstack/react-router"

import { answered, wholeNumber } from "../../../../server/answers.ts"
import { libraryFile } from "../../../../server/files.ts"

export const Route = createFileRoute("/api/library/$identifier/file")({
  server: {
    handlers: answered({
      GET: (call) => {
        const id = wholeNumber("identifier", call.param("identifier"))
        return libraryFile(call.console, id, Boolean(call.query("download")))
      },
    }),
  },
})
