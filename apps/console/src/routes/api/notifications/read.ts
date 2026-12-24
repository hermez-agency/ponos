import { readNotifications, recentNotifications } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, integer } from "../../../server/answers.ts"

/** One notification, or all of them when none is named. */
const Read = z.looseObject({ id: integer().nullish() })

export const Route = createFileRoute("/api/notifications/read")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { board, watch } = call.console
        const { id } = await call.body(Read)
        readNotifications(board, id ?? undefined)
        watch.ring()
        return call.json(recentNotifications(board))
      },
    }),
  },
})
