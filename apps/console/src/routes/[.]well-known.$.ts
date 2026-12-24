import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../server/answers.ts"
import { discovery } from "../server/consent.ts"

export const Route = createFileRoute("/.well-known/$")({
  server: {
    handlers: answered({ GET: (call) => call.json(discovery(call.param("_splat", /.*/), call.asking.base())) }),
  },
})
