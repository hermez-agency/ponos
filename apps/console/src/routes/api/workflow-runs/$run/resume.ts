import { resumeWorkflowRun } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../../server/answers.ts"
import { Resumed } from "../../../../server/shapes/bodies.ts"

/** The new execution's id: the old one stays as it ended. */
export const Route = createFileRoute("/api/workflow-runs/$run/resume")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { node } = await call.body(Resumed)
        const { id } = resumeWorkflowRun(call.console.board, call.param("run", PAGE), node)
        return call.json({ id })
      },
    }),
  },
})
