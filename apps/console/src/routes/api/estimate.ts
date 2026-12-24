import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { estimated } from "../../server/board.ts"

export const Route = createFileRoute("/api/estimate")({
  server: {
    handlers: answered({
      GET: (call) => {
        const [project, type, subtype, model] = ["project", "type", "subtype", "model"].map((name) => call.query(name))
        return call.json(estimated(call.console, { project: project ?? "", type: type ?? "", subtype: subtype ?? "", model: model ?? "" }))
      },
    }),
  },
})
