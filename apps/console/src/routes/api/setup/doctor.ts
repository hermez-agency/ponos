import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { doctor } from "../../../server/setup.ts"

export const Route = createFileRoute("/api/setup/doctor")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await doctor(call.console)),
    }),
  },
})
