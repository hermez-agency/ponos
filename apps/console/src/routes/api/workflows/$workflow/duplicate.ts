import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../../server/answers.ts"
import { Duplicated } from "../../../../server/shapes/bodies.ts"
import { duplicatedWorkflow } from "../../../../server/views.ts"

/** The page names the copy, in the language it speaks. */
export const Route = createFileRoute("/api/workflows/$workflow/duplicate")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { name } = await call.body(Duplicated)
        return call.json(duplicatedWorkflow(call.console, call.param("workflow", PAGE), name))
      },
    }),
  },
})
