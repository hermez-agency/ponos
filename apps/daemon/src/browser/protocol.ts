/**
 * What `ponos-browser` answers on its standard output: the few messages of MCP a stdio server
 * needs, one JSON-RPC message a line. The rest of the protocol is a library for servers that
 * need the rest of the protocol.
 */

import { BROWSER_SERVER } from "@ponos/core"

import { isTable } from "../guards/decision.ts"
import type { Engine } from "./engine.ts"
import { Refused } from "./engine.ts"
import { called, TOOLS } from "./tools.ts"

const PROTOCOL = "2025-06-18"

/** One message, and what is sent back: null for a notification. */
export async function handle(engine: Engine, message: Readonly<Record<string, unknown>>): Promise<object | null> {
  const { id, method } = message
  if (id === undefined || id === null) return null
  const params = isTable(message["params"]) ? message["params"] : {}
  const answered = (result: object) => ({ jsonrpc: "2.0", id, result })
  if (method === "initialize") {
    return answered({
      protocolVersion: params["protocolVersion"] || PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: { name: BROWSER_SERVER, version: "1" },
      instructions:
        "Ponos's browser. Sign in with browser_login and the name of a login entry; never type a password yourself.",
    })
  }
  if (method === "ping") return answered({})
  if (method === "tools/list") {
    const tools = Object.entries(TOOLS).map(([name, { description, inputSchema }]) => ({ name, description, inputSchema }))
    return answered({ tools })
  }
  if (method !== "tools/call") return { jsonrpc: "2.0", id, error: { code: -32601, message: `no method ${String(method)}` } }
  try {
    const given = isTable(params["arguments"]) ? params["arguments"] : {}
    return answered({ content: await called(engine, String(params["name"] ?? ""), given), isError: false })
  } catch (error) {
    // Said to the model, which carries on.
    const said = error instanceof Refused ? error.message : error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    return answered({ content: [{ type: "text", text: engine.maskedError(said) }], isError: true })
  }
}
