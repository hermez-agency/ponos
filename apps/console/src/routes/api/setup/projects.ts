import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { projectChoices } from "../../../server/setup.ts"

export const Route = createFileRoute("/api/setup/projects")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await projectChoices(call.console)),
    }),
  },
})
