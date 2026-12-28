import { duplicateWorkflow } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../../server/answers.ts"
import { Duplicated } from "../../../../server/shapes/bodies.ts"
import { workflowView } from "../../../../server/views.ts"

/** The page names the copy, in the language it speaks. */
export const Route = createFileRoute("/api/workflows/$workflow/duplicate")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { name } = await call.body(Duplicated)
        return call.json(workflowView(call.console, duplicateWorkflow(call.console.board, call.param("workflow", PAGE), name)))
      },
    }),
  },
})
