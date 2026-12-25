/**
 * Reaching the console from a phone, over Tailscale, without opening it — `tailscale.py`.
 *
 * **Two doors, and never the same one.** The console starts sessions and opens a shell: it
 * stays inside the tailnet. The MCP connector is called by servers that are not on it, so
 * those paths — and only those — are public, behind keys of their own. Funnel is a property
 * of a host *and port*, not of a path: hence two ports. The console refuses its other paths
 * to a request that carries Funnel's header, for the day a handler is added by hand.
 *
 * **A loop and not a one-shot.** `tailscaled` keeps the configuration across restarts, but a
 * laptop is closed, moved, and logged out of its tailnet: `watch` puts it back when it
 * drifted, and waits while the node is not connected.
 */

import { execFile } from "node:child_process"
import { setTimeout as pause } from "node:timers/promises"

/** The one port of the console inside the tailnet, and the one Funnel opens (443, 8443 or 10000). */
export const PRIVATE_PORT = 8443
export const PUBLIC_PORT = 443

/** What Funnel, the public Internet, may reach: the MCP, its authorisation, the triggers. */
export const PUBLIC_PATHS = ["/mcp", "/oauth", "/.well-known", "/api/hooks"] as const

/** The header Funnel puts on every request that came through it, whatever the caller sent. */
export const FUNNEL_HEADER = "Tailscale-Funnel-Request"

/** The command is missing, or refused. */
export class TailscaleError extends Error {}

export interface Answered {
  code: number
  out: string
  err: string
}
export type Run = (args: readonly string[]) => Promise<Answered>

/** `Running` when connected; `Stopped`, `NeedsLogin`… otherwise — and this machine's name on the tailnet. */
export interface Node {
  state: string
  name: string
}

export const connected = ({ name, state }: Node): boolean => state === "Running" && name !== ""

/** Whether a request that came through Funnel may reach `route`. */
export function funnelAllowed(route: string): boolean {
  return PUBLIC_PATHS.some((path) => route === path || route.startsWith(`${path}/`))
}

const localOf = (port: number): string => `http://127.0.0.1:${port}`

/** The invocations that put the two doors up, in order. */
export function commands(port: number): string[][] {
  const funnels = PUBLIC_PATHS.map((path) => [
    "funnel", "--bg", `--https=${PUBLIC_PORT}`, `--set-path=${path}`, localOf(port) + path,
  ])
  return [["serve", "--bg", `--https=${PRIVATE_PORT}`, localOf(port)], ...funnels]
}

/** Those that take both down. */
export function withdrawals(): string[][] {
  return [
    ["funnel", `--https=${PUBLIC_PORT}`, "off"],
    ["serve", `--https=${PRIVATE_PORT}`, "off"],
  ]
}

type Table = Record<string, unknown>
const table = (value: unknown): Table =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Table) : {}

function read(json: string): Table | null {
  try {
    return table(JSON.parse(json))
  } catch {
    return null
  }
}

/** `tailscale status --json`, reduced to what a decision needs. */
export function parseNode(status: string): Node {
  const said = read(status)
  if (!said) return { state: "unknown", name: "" }
  const { DNSName: name } = table(said["Self"])
  return {
    state: String(said["BackendState"] || "unknown"),
    name: typeof name === "string" ? name.replace(/\.+$/, "") : "",
  }
}

const bare = (address: string): string => address.replace(/\/+$/, "")

/** Whether `tailscale serve status --json` already holds exactly our two doors. */
export function configured(serve: string, name: string, port: number): boolean {
  const said = read(serve)
  if (!said) return false
  const handlers = (at: number) => table(table(table(said["Web"])[`${name}:${at}`])["Handlers"])
  const proxies = (handler: unknown, target: string) => bare(String(table(handler)["Proxy"] ?? "")) === bare(target)
  if (!proxies(handlers(PRIVATE_PORT)["/"], localOf(port))) return false
  const open = handlers(PUBLIC_PORT)
  if (Object.keys(open).length !== PUBLIC_PATHS.length) return false
  if (!PUBLIC_PATHS.every((path) => proxies(open[path], localOf(port) + path))) return false
  const funnel = table(said["AllowFunnel"])
  return Boolean(funnel[`${name}:${PUBLIC_PORT}`]) && !funnel[`${name}:${PRIVATE_PORT}`]
}

/** The `tailscale` of this machine. */
export const tailscale: Run = (args) =>
  new Promise((answered, refused) => {
    execFile("tailscale", [...args], { timeout: 60_000 }, (error, out, err) => {
      if (!error) return answered({ code: 0, out, err })
      if (typeof error.code === "number") return answered({ code: error.code, out, err })
      const missing = error.code === "ENOENT"
      const why = missing ? "tailscale is not installed — https://tailscale.com/download" : `tailscale ${args.join(" ")}: ${error.message}`
      refused(new TailscaleError(why))
    })
  })

export async function node(run: Run = tailscale): Promise<Node> {
  return parseNode((await run(["status", "--json"])).out)
}

/** Put both doors up; throws with what `tailscale` said when one is refused. */
export async function apply(port: number, run: Run = tailscale): Promise<void> {
  for (const args of commands(port)) {
    const { code, err, out } = await run(args)
    if (code === 0) continue
    const said = (err || out).trim().split("\n").at(-1)
    throw new TailscaleError(`tailscale ${args.join(" ")}: ${said || "refused"}`)
  }
}

export async function withdraw(run: Run = tailscale): Promise<void> {
  for (const args of withdrawals()) await run(args)
}

export async function inPlace(port: number, name: string, run: Run = tailscale): Promise<boolean> {
  return configured((await run(["serve", "status", "--json"])).out, name, port)
}

export interface Watching {
  run?: Run
  /** In seconds, between two looks. */
  interval?: number
  sleep?: (seconds: number) => Promise<unknown>
  say?: (line: string) => void
  /** How many looks, for a test; endless in the unit. */
  rounds?: number
}

/**
 * Keep the two doors up for as long as the machine is on a tailnet. A refusal is said once and
 * tried again at the next look: a funnel the tailnet's policy does not allow yet is something a
 * person settles elsewhere, after which this goes through by itself.
 */
export async function watch(port: number, watching: Watching = {}): Promise<void> {
  const { interval = 30, rounds = Infinity, run = tailscale, say = console.log, sleep = (seconds) => pause(seconds * 1000) } = watching
  let waiting = false
  let last = ""
  for (let round = 0; round < rounds; round += 1) {
    try {
      const current = await node(run)
      if (!connected(current)) {
        if (!waiting) say(`tailscale is ${current.state}: waiting for the tailnet`)
        waiting = true
      } else {
        waiting = false
        if (!(await inPlace(port, current.name, run))) {
          await apply(port, run)
          say(`serving https://${current.name}:${PRIVATE_PORT} (tailnet) and ${PUBLIC_PATHS.join(", ")} on ${PUBLIC_PORT} (funnel)`)
        }
        last = ""
      }
    } catch (error) {
      if (!(error instanceof TailscaleError)) throw error
      if (error.message !== last) say(error.message)
      last = error.message
    }
    await sleep(interval)
  }
}
