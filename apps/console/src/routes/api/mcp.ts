import { trimEnd } from "@ponos/core"
import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** The addresses to paste and the clients that already hold a key — no key. */
export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { config, loopback, oauth } = call.console
        const { url } = config.web
        const clients = oauth.clients().map(({ id, name, scope }) => ({ id, name, scope }))
        return call.json({ local: `${loopback}/mcp`, public: url ? `${trimEnd(url, "/")}/mcp` : "", clients })
      },
    }),
  },
})
