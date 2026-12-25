/** Which conversation a request writes for, when it says so: read by `touches.ts`, set by every route and by the MCP server. */

import { AsyncLocalStorage } from "node:async_hooks"

const CHAT_HEADER = "X-Ponos-Chat"

/** Where a write came from: the conversation it names, or the MCP tool that made it. */
export interface Origin {
  chat?: string
  tool?: string
}

const origins = new AsyncLocalStorage<Origin>()

/** Answer a request with what it writes given to the conversation it names. */
export function onBehalf<T>(request: Request, work: () => T): T {
  const chat = (request.headers.get(CHAT_HEADER) ?? "").trim()
  return chat && request.method !== "GET" ? origins.run({ chat }, work) : work()
}

/** Do what an MCP tool does: the conversation that called it is found by the tool's name. */
export function byTool<T>(tool: string, work: () => T): T {
  return origins.run({ tool }, work)
}

export function originNow(): Origin | undefined {
  return origins.getStore()
}
