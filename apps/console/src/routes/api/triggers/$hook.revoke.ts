import { revokeTrigger } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, NotThere } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/triggers/$hook/revoke")({
  server: {
    handlers: answered({
      POST: (call) => {
        const id = call.param("hook")
        if (!revokeTrigger(call.console.board, id)) throw new NotThere("no such trigger")
        return call.json({ id })
      },
    }),
  },
})
