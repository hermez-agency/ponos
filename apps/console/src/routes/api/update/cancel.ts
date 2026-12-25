import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { upgradeOf } from "./index.ts"

export const Route = createFileRoute("/api/update/cancel")({
  server: {
    handlers: answered({
      POST: (call) => call.json(upgradeOf(call).cancel()),
    }),
  },
})
