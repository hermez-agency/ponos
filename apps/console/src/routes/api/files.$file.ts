import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../server/answers.ts"
import { pageFile } from "../../server/files.ts"

export const Route = createFileRoute("/api/files/$file")({
  server: { handlers: answered({ GET: (call) => pageFile(call.console, call.param("file", PAGE)) }) },
})
