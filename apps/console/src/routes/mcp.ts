import { createFileRoute } from "@tanstack/react-router"

import { answered, bodyOf, refused } from "../server/answers.ts"
import { granted } from "../server/consent.ts"

const failed = (code: number, message: string) => ({ jsonrpc: "2.0", id: null, error: { code, message } })

/**
 * The MCP server's door, and its keys: the tools behind it are PON-892's. A key first,
 * whatever is asked: the 401 is what tells a client to connect.
 */
export const Route = createFileRoute("/mcp")({
  server: {
    handlers: answered({
      GET: (call) => {
        const grant = granted(call)
        if (grant instanceof Response) return grant
        const headers = { Allow: "POST", "Content-Type": "text/plain; charset=utf-8" }
        return new Response("", { status: 405, headers })
      },
      POST: async (call) => {
        const body = await bodyOf(call.request)
        if (body === null) return refused(413, "a message is smaller than that")
        const grant = granted(call)
        if (grant instanceof Response) return grant
        try {
          JSON.parse(body)
        } catch {
          return call.json(failed(-32700, "not JSON"), 400)
        }
        return call.json(failed(-32601, "this console serves no tool yet"))
      },
    }),
  },
})
