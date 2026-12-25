import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, boolean } from "../../server/answers.ts"

export const Route = createFileRoute("/api/orca")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await call.console.daemon.orca()),
      POST: async (call) => {
        const { on } = await call.body(z.object({ on: boolean() }))
        return call.json(await call.console.daemon.switchOrca(on))
      },
    }),
  },
})
