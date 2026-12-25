/**
 * Whether the profiles' Chromium really starts here, asked by starting it — `browser_probe.py`.
 *
 * Everything else that can be looked at was in place on a container where no session could
 * browse: what failed was the start itself, on a temporary folder too long for a socket. So
 * one is started the way a session does it, over the standard input of the same server, and
 * asked for a page — on a profile of its own, empty and thrown away: the real ones may be held.
 *
 * A start that worked is not asked again of the same command by the same process: each one is
 * a window on the desktop. A failure always is.
 */

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"

import type { Browsers } from "@ponos/core/agent"
import type { BrowserHolds } from "@ponos/db"

import { isTable } from "../guards/decision.ts"
import { dropTmp, makeTmp } from "../leftovers.ts"
import { profileServer } from "../prompts/held.ts"
import { endGroup } from "../session/group.ts"
import { outputDir, profileServers, type StdioServer } from "./profiles.ts"

/** In seconds: a cold Chromium on a small server takes ten, a stuck one says nothing. */
const TIMEOUT = 45

const worked = new Set<string>()

/** Why a session's Chromium does not start here, "" when it does. Never throws. */
export async function whyNoChromium(browsers: Browsers, holds: BrowserHolds, timeout = TIMEOUT): Promise<string> {
  if (worked.has(browsers.command)) return ""
  const identifier = randomUUID()
  const name = `probe-${identifier.slice(0, 8)}`
  // As long as a session's, since it is one: the folder that failed.
  const scratch = makeTmp(identifier)
  const folder = mkdtempSync(join(tmpdir(), "ponos-probe-"))
  try {
    const probed = { ...browsers, profiles: { [name]: { name, folder, identity: "" } } }
    const server = profileServers(probed, [name], holds)[profileServer(name)]
    if (!server) return "no server is described for it"
    holds.makeShortTmp(name)
    const why = await navigated(server, { ...process.env, ...(scratch && { TMPDIR: scratch }) }, timeout)
    if (!why) worked.add(browsers.command)
    return why
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  } finally {
    await dropTmp(scratch)
    holds.dropShortTmp(name)
    for (const left of [folder, outputDir(name)]) await rm(left, { recursive: true, force: true })
  }
}

/** Start the server, open an empty page, close it: what went wrong, or "". */
async function navigated(server: StdioServer, inherited: NodeJS.ProcessEnv, timeout: number): Promise<string> {
  const child = spawn(server.command, server.args, {
    env: { ...inherited, ...server.env },
    stdio: ["pipe", "pipe", "ignore"],
    detached: true,
  }) as unknown as ChildProcessWithoutNullStreams
  child.stdin.on("error", () => {})
  const gone = new Promise<void>((over) => child.once("close", () => over()).once("error", () => over()))
  let late: NodeJS.Timeout | undefined
  const tooLate = new Promise<string>((over) => {
    late = setTimeout(() => over(`no answer in ${timeout} s`), timeout * 1000)
  })
  try {
    return await Promise.race([asked(child), tooLate])
  } finally {
    clearTimeout(late)
    // Its input closed is how it is told to leave; killed whole, its Chromium with it, when it does not.
    child.stdin.end()
    await Promise.race([gone, new Promise((over) => setTimeout(over, 10_000).unref())])
    if (child.pid) await endGroup(child.pid)
  }
}

async function asked(child: ChildProcessWithoutNullStreams): Promise<string> {
  const failure = new Promise<never>((_, failed) => child.once("error", failed))
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const send = (message: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`)
  /** The answer to one request; what the server says on its own meanwhile is passed over. */
  const answer = async (id: number, method: string, params: object): Promise<Record<string, unknown>> => {
    send({ id, method, params })
    for (;;) {
      const { done, value } = await Promise.race([lines.next(), failure])
      if (done) throw new Error("the server stopped without an answer")
      const said: unknown = JSON.parse(value)
      if (isTable(said) && said["id"] === id) return said
    }
  }
  await answer(1, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "ponos", version: "1" },
  })
  send({ method: "notifications/initialized" })
  const said = await answer(2, "tools/call", { name: "browser_navigate", arguments: { url: "about:blank" } })
  const { result } = said
  if (isTable(result) && result["isError"] !== true) return ""
  const parts = isTable(result) && Array.isArray(result["content"]) ? (result["content"] as unknown[]) : []
  const texts = parts.map((part) => (isTable(part) ? String(part["text"] ?? "") : ""))
  return texts.join("\n") || JSON.stringify(said["error"] ?? said)
}
