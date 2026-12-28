import { workflowStepTexts } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, NotThere, PAGE } from "../../../../../server/answers.ts"

export const Route = createFileRoute("/api/workflow-runs/$run/steps/$node")({
  server: {
    handlers: answered({
      GET: (call) => {
        const texts = workflowStepTexts(call.console.board, call.param("run", PAGE), call.param("node"))
        if (!texts) throw new NotThere("no such step in this execution")
        return call.json(texts)
      },
    }),
  },
})
