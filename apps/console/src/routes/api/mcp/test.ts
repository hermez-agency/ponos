import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"
import { mcpAddresses, probe } from "../../../server/mcp-servers.ts"

const Probe = z.looseObject({ target: textField("") })

/** Whether a client would reach this server: the address tried is one of the two the tab offers, never one the page typed. */
export const Route = createFileRoute("/api/mcp/test")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { target } = await call.body(Probe)
        const { local, public: reached } = mcpAddresses(call.console)
        return call.json(await probe(call.console.http, target === "public" ? reached : local))
      },
    }),
  },
})
