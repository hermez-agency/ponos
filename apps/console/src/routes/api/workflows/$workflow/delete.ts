import { deleteWorkflow } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, PAGE } from "../../../../server/answers.ts"

export const Route = createFileRoute("/api/workflows/$workflow/delete")({
  server: {
    handlers: answered({
      POST: (call) => {
        const { id, name } = deleteWorkflow(call.console.board, call.param("workflow", PAGE))
        return call.json({ id, name })
      },
    }),
  },
})
