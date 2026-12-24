import { STATUS } from "@ponos/core"
import { currentPause, listTickets } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** Whether Ponos is paused, since when, by whom, until when, and how many ready tickets wait. */
export const Route = createFileRoute("/api/runner")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { board, state } = call.console
        return call.json({ pause: currentPause(state), ready: listTickets(board, { status: STATUS.ready }).length })
      },
    }),
  },
})
