/**
 * The TypeScript console with the Python one behind it, for the browser tests.
 *
 *     node e2e/bridge.ts 8790 python3 service run
 *
 * The pages came over before the last of the API: an address under `/api/` this console has no
 * route for is asked of the Python one, on the same throwaway board. So a route ported is
 * tested here the day it lands, with no list to keep — and the day nothing is left to ask,
 * this file goes. `scripts/workbench.py` starts it, in an environment made for a test.
 *
 * What the console asks of the daemon (find ideas, score them) is answered here by the daemon's
 * own code, on its socket, with no scheduler: no ticket of these boards is ever started.
 *
 * Both consoles read one state, their sessions included: only the name of the cookie differs,
 * which carries the port.
 */

import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { request as ask } from "node:http"
import { connect, createServer } from "node:net"
import { join } from "node:path"
import { Readable } from "node:stream"
import { setTimeout as later } from "node:timers/promises"

import type * as Asks from "../../daemon/src/asks.ts"
import type * as Control from "../../daemon/src/control.ts"
import type * as Ending from "../../daemon/src/ending.ts"
import type * as Running from "../../daemon/src/runner.ts"
import type { serve as Serve } from "../src/server.ts"

const [given = "", command = "python3", ...words] = process.argv.slice(2)
const port = Number(given)

// A socket's address holds a hundred characters, and the state may be deeper than that under the
// temporary directory of a session: everything here goes by a short link to it.
const short = mkdtempSync("/tmp/ponos-")
symlinkSync(process.env["XDG_STATE_HOME"] ?? "", join(short, "s"))
process.env["XDG_STATE_HOME"] = join(short, "s")
process.once("exit", () => rmSync(short, { recursive: true, force: true }))

const built = new URL("../dist/", import.meta.url)
const { serve } = (await import(new URL("server/server.js", built).href)) as { serve: typeof Serve }
const daemon = <T>(name: string) => import(new URL(`../../daemon/dist/${name}.js`, import.meta.url).href) as Promise<T>
const { consoleAsks } = await daemon<typeof Asks>("asks")
const { listen } = await daemon<typeof Control>("control")
const { endSession } = await daemon<typeof Ending>("ending")
const { Runner } = await daemon<typeof Running>("runner")

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1")
  await once(server, "listening")
  const { port: free } = server.address() as { port: number }
  server.close()
  await once(server, "close")
  return free
}

const behind = new URL("behind.py", import.meta.url).pathname
const python = await freePort()
let running: ChildProcess | undefined
let stopping = false

/** A Python console loaded, and waiting to be told to start: see `behind.py`. */
const loaded = () =>
  spawn(command, [behind, ...words, "--port", String(python)], { stdio: ["pipe", "ignore", "inherit"] })
let next = loaded()

/** The Python console, up: started, or started again to read what the first connection wrote. */
async function startPython(): Promise<void> {
  if (running) {
    // At once: asked politely, it waits for the pages that follow its stream.
    running.removeAllListeners("exit").kill("SIGKILL")
    await once(running, "exit")
  }
  running = next
  running.once("exit", () => stopping || process.exit(1))
  running.stdin?.end("\n")
  for (;;) {
    const socket = connect(python, "127.0.0.1")
    const up = await new Promise((said) => socket.once("connect", () => said(true)).once("error", () => said(false)))
    socket.destroy()
    if (up) return
    await later(100)
  }
}

const renamed = (text: string, from: number, to: number) => text.replaceAll(`ponos_token_${from}=`, `ponos_token_${to}=`)

/** The Python console's answer to that request, streamed as it comes. */
async function askPython(request: Request, body: Buffer | null): Promise<Response> {
  await up
  const { pathname, search } = new URL(request.url)
  const headers = Object.fromEntries(request.headers)
  if (headers["cookie"]) headers["cookie"] = renamed(headers["cookie"], port, python)
  // Said again by Node, from the body it is handed.
  delete headers["transfer-encoding"]
  delete headers["content-length"]
  if (body) headers["content-length"] = String(body.length)
  return new Promise((answered, failed) => {
    const to = { host: "127.0.0.1", port: python, path: pathname + search, method: request.method, headers }
    const asking = ask(to, (answer) => {
      const said = new Headers()
      for (const [name, value] of Object.entries(answer.headers)) {
        if (["connection", "transfer-encoding", "keep-alive"].includes(name)) continue
        for (const one of [value ?? ""].flat()) said.append(name, renamed(one, python, port))
      }
      const status = answer.statusCode ?? 502
      const empty = status === 204 || status === 304
      answered(new Response(empty ? null : (Readable.toWeb(answer) as ReadableStream), { status, headers: said }))
    })
    asking.once("error", failed)
    // A page that closed its stream closes the one behind it, or the Python keeps a follower a page.
    request.signal.addEventListener("abort", () => asking.destroy())
    asking.end(body ?? undefined)
  })
}

/** What this console tells the page itself, reading the board both of them serve. */
const MINE = new Set(["board", "changes", "sync", "sessions", "step", "notifications", "pause", "notice", "upgrade", "command"])

/**
 * The two streams as one: this console's, and what the Python says of the pages it still
 * answers for (a conversation, the ideas' plan). Its events lose their number, which is what
 * a page that reconnects resumes from: that one is this console's.
 */
function joined(mine: Response, theirs: Response): Response {
  const readers = [mine, theirs].map(({ body }) => (body as ReadableStream<Uint8Array>).getReader())
  const say = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start: (stream) => {
      const [own, other] = readers
      const end = () => {
        for (const reader of readers) void reader.cancel().catch(() => {})
        try {
          stream.close()
        } catch {
          // Closed by the page first.
        }
      }
      void (async () => {
        for (let read = await own?.read(); read && !read.done; read = await own?.read()) stream.enqueue(read.value)
      })()
        .catch(() => {})
        .finally(end)
      void (async () => {
        const text = new TextDecoder()
        let held = ""
        for (let read = await other?.read(); read && !read.done; read = await other?.read()) {
          held += text.decode(read.value, { stream: true })
          const events = held.split("\n\n")
          held = events.pop() ?? ""
          for (const event of events) {
            const kind = /^event: (.*)$/m.exec(event)?.[1]
            // Something it did on its own reached the board: this console reads it again.
            if (kind === "changes") nudge()
            if (kind && !MINE.has(kind)) stream.enqueue(say.encode(`${event.replace(/^id: .*\n/m, "")}\n\n`))
          }
        }
      })().catch(() => {})
    },
    cancel: () => {
      for (const reader of readers) void reader.cancel().catch(() => {})
    },
  })
  return new Response(body, mine)
}

/** Written by the Python behind its back: the board this console holds is read again, as after its own writes. */
function nudge(): void {
  if (typeof serving !== "number") serving.console.watch.nudge()
}

/** Left to the Python: what it wrote, this console reads again. */
async function askedOfPython(request: Request, body: Buffer | null): Promise<Response> {
  const theirs = await askPython(request, body)
  if (request.method !== "GET") nudge()
  return theirs
}

/** No route of this console's: a page or a project it does not have is a 404 of its own. */
async function isUnserved(mine: Response): Promise<boolean> {
  if (mine.status !== 404 || !mine.headers.get("Content-Type")?.startsWith("application/json")) return false
  const { error = "" } = (await mine.clone().json()) as { error?: string }
  return error.startsWith("no such route: ")
}

let up = startPython()
await up
const serving = await serve({
  assets: new URL("client", built).pathname,
  port,
  behind: async (request, draw) => {
    const body = request.body ? Buffer.from(await request.arrayBuffer()) : null
    const { url, method, headers, signal } = request
    const { pathname } = new URL(url)
    // A write that names its conversation is a card under that answer (`web/touches.py`): it is
    // for the console that holds the conversations, the Python one until they are ported.
    if (headers.has("x-ponos-chat") && pathname.startsWith("/api/")) return askedOfPython(request, body)
    const mine = await draw(new Request(url, { method, headers, signal, body }))
    // The Python reads who may come in as it starts: the first connection is news to it.
    if (method === "POST" && pathname === "/api/setup" && mine.ok) up = startPython()
    if (!pathname.startsWith("/api/")) return mine
    if (pathname === "/api/events" && mine.ok) return joined(mine, await askPython(request, null))
    if (await isUnserved(mine)) return askedOfPython(request, body)
    // A move waits in the queue until its request is answered: the Python reads it from the board.
    if (method !== "GET" && typeof serving !== "number") serving.console.outbox.flush()
    return mine
  },
})
if (typeof serving === "number") process.exit(serving)
const { board, configFile, machine, state, vault } = serving.console
let runner: Running.Runner | undefined
/** Made when it is first asked for, and with the configuration of the moment. */
function asked(): Running.Runner {
  if (runner) runner.reconfigure()
  else runner = new Runner({ board, state, vault, file: configFile, machine })
  return runner
}
const orders = await listen(join(state, "daemon.sock"), {
  wake: () => {},
  reload: () => {},
  stop: endSession,
  asks: consoleAsks(asked, () => {}),
})
// Only a console nobody has claimed has a first connection to come.
if (serving.console.claimable) next = loaded()
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    stopping = true
    running?.kill()
    next.kill()
    orders.close()
    void serving.close().then(() => process.exit(0))
  })
}
