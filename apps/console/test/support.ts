import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { createServer, request } from "node:http"
import { dirname, join } from "node:path"
import { text as whole } from "node:stream/consumers"

import { afterAll } from "vitest"

import { home as anyHome, PYTHON_PATH } from "../../../packages/db/test/support.ts"

const SCRIPT = join(import.meta.dirname, "python_side.py")
const CONSOLE = join(import.meta.dirname, "..")

/** The home of a whole file, with that configuration and those keys. Called at its top: gone with it. */
export function home(configuration: string, keys: Record<string, string> = {}) {
  const at = anyHome(afterAll)
  Object.assign(at.environment, keys)
  writeFileSync(join(at.config, "config.toml"), configuration)
  return at
}

export type Home = ReturnType<typeof home>

/** The same home a second time: what two consoles write is compared, and one board cannot take it twice. */
export function twin(at: Home): Home {
  const other = anyHome(afterAll)
  const [from, to] = [at, other].map(({ state }) => dirname(dirname(state)))
  // `cp -a` and not `cpSync`, which opens to every account the directories it makes.
  if (from && to) execFileSync("cp", ["-a", join(from, "state"), join(from, "config"), to])
  return { ...other, environment: { ...at.environment, ...other.environment } }
}

/** The board filled by the functions of the Python that fill a real one: the ids it drew. */
export function seed(at: Home, what: "seed" | "cards" | "waiting" = "seed"): Record<string, string> & { files: number[] } {
  return JSON.parse(execFileSync(PYTHON_PATH, [SCRIPT, what], { env: at.environment, encoding: "utf8" }))
}

async function started(command: string, args: string[], environment: Record<string, string>) {
  const child = spawn(command, args, { cwd: CONSOLE, env: environment, stdio: ["ignore", "pipe", "ignore"] })
  running.push(() => child.kill())
  const early = once(child, "exit").then(() => {
    throw new Error(`${command} ${args.join(" ")} stopped before it listened`)
  })
  const [said] = (await Promise.race([once(child.stdout, "data"), early])) as [Buffer]
  const address = /http:\/\/\S+/.exec(String(said))?.[0]
  if (!address) throw new Error(`no address in ${String(said)}`)
  return { address, said: String(said) }
}

const running: (() => void)[] = []
afterAll(() => {
  for (const stop of running.splice(0)) stop()
})

/** The installed console on that home, in a process of its own; `code` for a first connection. */
export async function pythonConsole(at: Home, code = ""): Promise<string> {
  return (await started(PYTHON_PATH, [SCRIPT, "serve", code], at.environment)).address
}

/** The built console on that home, as it will be run — `pnpm run build` first; `hears` what it prints. */
export async function builtConsole(at: Home, hears?: (said: string) => void): Promise<string> {
  const { address, said } = await started(process.execPath, ["server.js"], { ...at.environment, PORT: "0" })
  hears?.(said)
  return address
}

/**
 * The daemon on that home, answering what a console asks and starting no ticket. A socket's
 * address holds a hundred characters, and a session's temporary folder may be deeper: the
 * home's state goes by a short link to it, for whatever is started there next.
 */
export async function daemonBeside(at: Home): Promise<void> {
  const short = mkdtempSync("/tmp/ponos-")
  running.push(() => rmSync(short, { recursive: true, force: true }))
  symlinkSync(dirname(at.state), join(short, "s"))
  at.environment["XDG_STATE_HOME"] = join(short, "s")
  await started(process.execPath, [join(import.meta.dirname, "daemon_side.ts")], at.environment)
}

/**
 * A daemon that hears what a console asks and does none of it: a score never comes, no
 * session is there to be told, and the rest is answered as when none runs.
 */
export async function deafDaemon(at: Home, heard: [string, unknown][] = []): Promise<void> {
  const daemon = createServer(async (asked, answer) => {
    const { url = "" } = asked
    const body = await whole(asked)
    heard.push([url, body && JSON.parse(body)])
    if (url === "/ideas/score") return
    if (url === "/pull-request") answer.end(JSON.stringify({ checks: [], files: [] }))
    else if (url === "/message") answer.end(JSON.stringify({ reached: false }))
    else answer.writeHead(url === "/wake" ? 202 : 503).end()
  })
  running.push(() => {
    daemon.closeAllConnections()
    daemon.close()
  })
  await new Promise<void>((ready) => daemon.listen(join(at.state, "daemon.sock"), ready))
}

/** A program that home finds on its PATH: a few lines of `sh`. */
export function tool(at: Home, name: string, script: string): void {
  writeFileSync(join(at.environment["PATH"] ?? "", name), `#!/bin/sh\n${script}\n`, { mode: 0o755 })
}

export interface Answer {
  status: number
  headers: Record<string, string>
  /** The JSON of a JSON answer, the text of any other. */
  body: unknown
}

export interface Asked {
  headers?: Record<string, string>
  /** Sent as JSON, or as it is when it is text or bytes. */
  body?: unknown
}

/**
 * One request, exactly as it is said: `fetch` neither sends a `Host` of another name nor
 * leaves an address the way it was typed. A write carries the console's own header.
 */
export function ask(address: string, method: string, path: string, { headers = {}, body }: Asked = {}): Promise<Answer> {
  const { hostname, port } = new URL(address)
  const sent = typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body)
  const own = method === "GET" || method === "HEAD" ? {} : { "X-Ponos": "1", "Content-Type": "application/json" }
  return new Promise((answered, failed) => {
    const asking = request({ hostname, port, path, method, headers: { ...own, ...headers }, agent: false }, (answer) => {
      const read: Buffer[] = []
      answer.on("data", (chunk: Buffer) => read.push(chunk))
      answer.once("error", failed)
      answer.once("end", () => {
        const text = Buffer.concat(read).toString()
        const said = Object.entries(answer.headers).map(([name, value]) => [name, String(value)])
        const json = answer.headers["content-type"]?.startsWith("application/json") && text
        answered({ status: answer.statusCode ?? 0, headers: Object.fromEntries(said), body: json ? JSON.parse(text) : text })
      })
    })
    asking.once("error", failed)
    asking.end(sent)
  })
}
