import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../server/answers.ts"

/** What a container's healthcheck asks. Nothing behind the door, so no key. */
export const Route = createFileRoute("/healthz")({
  server: { handlers: answered({ GET: (call) => call.json({ ok: true }) }) },
})
