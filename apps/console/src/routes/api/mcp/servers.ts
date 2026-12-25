import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { sessionServers } from "../../../server/mcp-servers.ts"

/** The MCP servers the sessions start with. */
export const Route = createFileRoute("/api/mcp/servers")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await sessionServers(call.console.machine)),
    }),
  },
})
