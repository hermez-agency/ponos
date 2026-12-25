import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { mcpAddresses } from "../../../server/mcp-servers.ts"

/** The addresses to paste and the clients that already hold a key — no key. */
export const Route = createFileRoute("/api/mcp/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const clients = call.console.oauth.clients().map(({ id, name, scope }) => ({ id, name, scope }))
        return call.json({ ...mcpAddresses(call.console), clients })
      },
    }),
  },
})
