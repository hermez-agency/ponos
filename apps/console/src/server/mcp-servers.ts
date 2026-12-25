/**
 * What the console's *MCP* tab needs to know, and the one thing it checks — `web/mcp_setup.py`.
 *
 * Two different things are called MCP here. The console *is* an MCP server (`mcp/`): the tab
 * hands its address to a client. And the sessions Ponos starts *use* servers that Claude Code
 * itself holds: those are read from `claude mcp list`, the one command that says both what is
 * configured and whether it answers.
 *
 * **No secret goes through here.** A server's command line or address, which may carry a key,
 * is cut down to what it is before it is sent.
 *
 * **The test asks without a key.** An unsigned request to `/mcp` is answered 401 and names
 * where the metadata is: that is a server that is up and tells where to connect. Reading the
 * metadata back catches the case that matters behind a proxy — an address the client reached
 * that is not the one the server believes it has. Each way it can fail is a `code`; the
 * sentence that says what to do about it is the page's.
 */

import { execFile } from "node:child_process"

import { lines, trim, trimEnd } from "@ponos/core"
import { type Http, type Installation, Unanswered, which } from "@ponos/core/agent"

import type { PonosConsole } from "./console.ts"

/** In seconds, for one answer of the server tried. */
const PROBE_TIMEOUT = 8
/** In ms: `claude mcp list` starts every stdio server to see whether it answers, and npx may download. */
const LIST_TIMEOUT = 60_000

/** The two addresses the tab offers to paste: this machine's, and the public one, "" for none. */
export function mcpAddresses({ config, loopback }: PonosConsole) {
  const { url } = config.web
  return { local: `${loopback}/mcp`, public: url ? `${trimEnd(url, "/")}/mcp` : "" }
}

// -- the test -------------------------------------------------------------------

/** Why there was no answer, from what the connection failed on. */
function unreached({ cause, offline }: Unanswered): string {
  const { code = "", syscall = "" } = (cause ?? {}) as { code?: string; syscall?: string }
  if (/CERT|SSL|TLS|^UNABLE_TO_/.test(code)) return "certificate"
  if (/TIMEDOUT|TIMEOUT/.test(code)) return "timeout"
  if (syscall === "getaddrinfo") return "unknown-host"
  // Otherwise a connection cut halfway through the answer.
  return offline ? "unreachable" : "not-mcp"
}

const said = (code: string, status = 0) => ({ ok: code === "ok", code, status })

/** Ask `address`, which ends in `/mcp`, for the 401 a live server gives. */
export async function probe(http: Http, address: string) {
  if (!address) return said("no-address")
  try {
    const { status, headers } = await http.send("POST", address, {
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      timeout: PROBE_TIMEOUT,
    })
    if (status === 404) return said("not-found", status)
    if (status === 403 || status === 421) return said("misrouted", status)
    if (status !== 401) return said("unexpected", status)
    const [, announced] = /resource_metadata="([^"]+)"/.exec(headers.get("www-authenticate") ?? "") ?? []
    if (!announced) return said("not-mcp", status)
    const metadata = await http.send("GET", announced, { timeout: PROBE_TIMEOUT })
    if (metadata.status >= 400) return said("unreachable")
    const resource = metadata.json()
    // Not what a server of ours would say.
    if (typeof resource !== "object" || resource === null || Array.isArray(resource)) return said("not-mcp")
    const seen = String((resource as { resource?: unknown }).resource ?? "")
    return seen === address ? said("ok", status) : { ...said("address-mismatch", status), seen }
  } catch (error) {
    if (!(error instanceof Unanswered)) throw error
    return said(unreached(error))
  }
}

// -- the servers of the sessions --------------------------------------------------

/** `name: what it runs - ✓ Connected`, one server a line, as `claude mcp list` prints it. */
const LINE = /^(?<name>.+?): (?<target>.+) - (?<mark>[✓✗!⚠])\s*(?<said>.*)$/u

/**
 * What a server runs, without what could be a key in it: an address keeps its host and path
 * (the query and the user are where keys go), a command its program alone.
 */
function described(target: string): string {
  const line = trim(target).replace(/\s*\((?:HTTP|SSE|stdio)\)\s*$/, "")
  const url = /^https?:\/\//.test(line) ? URL.parse(line) : null
  if (!url) return line.split(" ")[0] ?? ""
  // The path as it was written: a bare host has none.
  const path = url.pathname === "/" && !/^https?:\/\/[^/]*\//.test(line) ? "" : url.pathname
  return `${url.protocol}//${url.host}${path}`
}

/** The servers `claude mcp list` printed, each ok, to authenticate, or failing. */
export function listedServers(output: string) {
  return lines(output).flatMap((line) => {
    const { name, target = "", mark, said: standing = "" } = LINE.exec(trim(line))?.groups ?? {}
    if (!name) return []
    const state = /auth/i.test(standing) ? "auth" : mark === "✓" ? "ok" : "error"
    return [{ name, target: described(target), state }]
  })
}

/** The MCP servers Claude Code holds: those a session of Ponos starts with. */
export async function sessionServers({ environment }: Installation) {
  const binary = which("claude", environment["PATH"])
  if (!binary) return { available: false, servers: [], failed: false }
  const { code, out } = await new Promise<{ code: unknown; out: string }>((done) => {
    const running = execFile(binary, ["mcp", "list"], { env: environment, timeout: LIST_TIMEOUT }, (error, stdout) => {
      done({ code: error?.killed ? "killed" : (error?.code ?? 0), out: stdout })
    })
    running.stdin?.end()
  })
  // An exit is a number: anything else is a command that never ran, or that took too long.
  if (typeof code !== "number") return { available: true, servers: [], failed: true }
  return { available: true, servers: listedServers(out), failed: code !== 0 && !trim(out) }
}
