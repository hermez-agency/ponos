import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { serviceLog } from "../../server/journals.ts"

export const Route = createFileRoute("/api/service-log")({
  server: {
    handlers: answered({
      GET: (call) => {
        const asked = call.query("lines")
        return call.json(serviceLog(call.console, /^\d+$/.test(asked) ? Number(asked) : 500))
      },
    }),
  },
})
