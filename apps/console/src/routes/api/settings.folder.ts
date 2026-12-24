import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { folder } from "../../server/folder.ts"

export const Route = createFileRoute("/api/settings/folder")({
  server: { handlers: answered({ GET: (call) => call.json(folder(call.query("path"), call.console.machine.home)) }) },
})
