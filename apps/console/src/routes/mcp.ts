import { createFileRoute } from "@tanstack/react-router"

import { answered, bodyOf, refused } from "../server/answers.ts"
import { granted } from "../server/consent.ts"
import { answerTo, failed } from "../server/mcp/server.ts"

/**
 * The MCP server's door. A key first, whatever is asked: the 401 is what tells a client to
 * connect. Never the console's token nor its cookie, which open everything. `Origin` is not
 * checked: the `Host` check refuses a page that resolves its own name to this machine, and a
 * page anywhere holds no key to send.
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
        const { asking, console, request } = call
        const body = await bodyOf(request)
        if (body === null) return refused(413, "a message is smaller than that")
        const grant = granted(call)
        if (grant instanceof Response) return grant
        let message: unknown
        try {
          message = JSON.parse(body)
        } catch {
          return call.json(failed(null, -32700, "not JSON"), 400)
        }
        const said = await answerTo({ console, grant, address: asking.base() }, message)
        return said ? call.json(said) : new Response("", { status: 202, headers: { "Content-Type": "application/json" } })
      },
    }),
  },
})
