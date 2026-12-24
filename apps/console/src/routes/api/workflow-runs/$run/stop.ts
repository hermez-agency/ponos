import { Invalid } from "@ponos/core"
import { endWorkflowRun, getWorkflowRun } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, NotThere, PAGE } from "../../../../server/answers.ts"
import { workflowRunView } from "../../../../server/views.ts"

/** No further ticket is created; the one already made goes on, as any ticket. */
export const Route = createFileRoute("/api/workflow-runs/$run/stop")({
  server: {
    handlers: answered({
      POST: (call) => {
        const [{ board }, id] = [call.console, call.param("run", PAGE)]
        if (!getWorkflowRun(board, id)) throw new NotThere(`no execution with id ${id}`)
        if (!endWorkflowRun(board, id, "stopped")) throw new Invalid("this execution is already over")
        return call.json(workflowRunView(call.console, id))
      },
    }),
  },
})
