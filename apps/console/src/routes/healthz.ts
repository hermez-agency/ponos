import { createFileRoute } from "@tanstack/react-router"

/** What a container's healthcheck asks, as the Python console answers it. */
export const Route = createFileRoute("/healthz")({
  server: { handlers: { GET: () => Response.json({ ok: true }) } },
})
