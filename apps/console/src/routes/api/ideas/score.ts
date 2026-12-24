import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, optionalText } from "../../../server/answers.ts"

/** No project is every scope's; "" the workspace's. */
const Scope = z.looseObject({ project: optionalText() })

export const Route = createFileRoute("/api/ideas/score")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(call.console.ideas.scoreAll((await call.body(Scope)).project ?? null)),
    }),
  },
})
