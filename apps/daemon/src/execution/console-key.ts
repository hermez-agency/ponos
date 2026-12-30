/**
 * The key to the console a ticket's session is lent, so that it acts on Ponos without anybody
 * signing it in.
 *
 * **Drawn here, not asked of the console**: both open the same `ponos.db`, and the console may
 * be off. It is tried once before the session starts, since a server that does not answer would
 * be a tool that fails in the middle of the work.
 *
 * **It carries the session's id**, so that a daemon that takes the session back after a restart,
 * and never saw the key drawn, can still take it back at the end.
 *
 * **What it may not do is the console's to refuse** (`unattended` of `Grant`): this side only
 * says it in the prompt.
 */

import { rmSync } from "node:fs"
import { dirname } from "node:path"

import { firstLine, publicId } from "@ponos/core"
import { type Config, type Http, localConsole, Unanswered } from "@ponos/core/agent"
import { type Database, isDatabaseFailure, type ListedTicket, type Masking, OAuth, privateDir, writePrivate } from "@ponos/db"

import { serversIn } from "../desktop.ts"
import { isTable } from "../guards/decision.ts"
import { CONSOLE_SERVER } from "../prompts/conversation.ts"
import { heldConsole } from "../prompts/held.ts"
import type { Handle } from "../session/handle.ts"
import { beside, spared } from "./given.ts"

export interface KeyDesk {
  readonly board: Database
  readonly config: Config
  readonly dryRun: boolean
  readonly http: Http
  readonly masking: Masking
  say: (message: string) => void
}

/** How long a key outlives its session's own limit, in seconds. */
const MARGIN = 300
/** How long the console is given to answer, in seconds: it is on this machine. */
const PATIENCE = 5

/** A file of its own: it goes with the key, and the browser's is read again by the next try. */
const fileOf = (log: string): string => beside(log, ".console.json")

export interface Given {
  /** The servers its session is started with, the console's among them when it has a key. */
  mcpConfig?: string
  /** What it is told of it, "" without a key. */
  told: string
}

/** Run a session with a key of its own beside the servers it already has, taken back whatever becomes of it. */
export async function withConsole<T>(
  desk: KeyDesk,
  { session, ticket }: { session: string; ticket: ListedTicket },
  { log, servers = "" }: { log: string; servers?: string | undefined },
  work: (given: Given) => Promise<T>,
): Promise<T> {
  const without = { told: "", ...(servers && { mcpConfig: servers }) }
  if (desk.dryRun) return work(without)
  try {
    const why = await lend(desk, session, `Session ${publicId(ticket) || ticket.id}`, { log, servers })
    if (!why) return await work({ told: heldConsole(), mcpConfig: fileOf(log) })
    takeBackKey(desk, { session, log })
    desk.say(`    ! this session goes without the tools of Ponos's console: ${why}`)
    return await work(without)
  } finally {
    takeBackKey(desk, { session, log })
  }
}

/** Draw it, try it and write it down; why it could not be, "" once it is there. */
async function lend(
  { board, config, http, masking }: KeyDesk,
  session: string,
  name: string,
  { log, servers }: { log: string; servers: string },
): Promise<string> {
  const url = `${localConsole(config)}/mcp`
  try {
    const token = new OAuth(board).lendSession(session, name, config.runner.timeout_minutes * 60 + MARGIN)
    masking.remember(token)
    const headers = { Authorization: `Bearer ${token}` }
    const mcpServers = { ...(servers && serversIn(servers)), [CONSOLE_SERVER]: { type: "http", url, headers } }
    // Before it is tried: what takes the key back reads it there.
    privateDir(dirname(log))
    writePrivate(fileOf(log), JSON.stringify({ mcpServers }))
    const { status } = await http.send("POST", url, {
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      timeout: PATIENCE,
      attempts: 1,
    })
    return status === 200 ? "" : `${url} answered ${status}`
  } catch (error) {
    if (error instanceof Unanswered) return `${url} does not answer (${error.message})`
    if (error instanceof Error && (isDatabaseFailure(error) || "code" in error)) return firstLine(error)
    throw error
  }
}

/** The session is over: its key opens nothing any more, and the file that held it goes. */
export function takeBackKey({ board, masking }: KeyDesk, { log, session }: Pick<Handle, "log" | "session">): void {
  const file = fileOf(log)
  const token = tokenIn(file)
  spared(`the key of the session ${session} was not taken back`, undefined, () => {
    new OAuth(board).takeBackSession(session)
    rmSync(file, { force: true })
    if (token) masking.forget(token)
  })
}

/** Mask the key of a session an earlier runner started: this one never saw it drawn. */
export function maskKey({ masking }: Pick<KeyDesk, "masking">, { log }: Pick<Handle, "log">): void {
  masking.remember(tokenIn(fileOf(log)))
}

function tokenIn(file: string): string {
  const server = serversIn(file)[CONSOLE_SERVER]
  const headers = isTable(server) ? server["headers"] : null
  const said = isTable(headers) ? headers["Authorization"] : ""
  return typeof said === "string" ? said.replace(/^Bearer /, "") : ""
}
