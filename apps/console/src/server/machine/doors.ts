/**
 * The machine's two doors, as WebSockets: the container's desktop and a shell in it — the
 * `Guard._socket` and the two sockets of `web/app.py`.
 *
 * Either is the whole machine: the vault's keys on disk, the clones, the signed-in browsers.
 * So everything is checked before the connection is accepted, and whoever is refused gets a
 * plain 403 and nothing to talk to. The guard's header cannot be asked of a WebSocket — a
 * browser opens one from any page, the cookie attached — and what stands for it is the
 * `Origin`, which a browser always sends and no page can forge. Then an admin, from this
 * machine or the tailnet, with a pass the confirmation gave (`passes.ts`).
 *
 * The desktop is Xvnc on loopback, relayed as websockify does, so that no VNC port ever has
 * to be published. The shell lives as long as its WebSocket.
 */

import type { IncomingMessage, Server } from "node:http"
import { connect, type Socket } from "node:net"
import type { Duplex } from "node:stream"

import { desktopAddress } from "@ponos/core/agent"
import { WebSocket, WebSocketServer } from "ws"

import { Asking } from "../asking.ts"
import type { PonosConsole } from "../console.ts"
import type { Door } from "./passes.ts"
import { Shell } from "./shell.ts"

const PATHS = new Map<string, Door>([
  ["/api/machine/desktop", "desktop"],
  ["/api/machine/terminal", "terminal"],
])

/** In milliseconds. */
const CONNECTING = 5000
/** How often the other side is asked whether it is there: a network that goes says nothing. */
const PULSE = 20_000
/** What may wait to be sent before the reading stops: a screen on a slow link is large. */
const HELD_BACK = 1024 * 1024
const LARGEST = 16 * 1024 * 1024

export class Doors {
  readonly #console: PonosConsole
  readonly #sockets = new WebSocketServer({
    noServer: true,
    maxPayload: LARGEST,
    handleProtocols: (offered) => (offered.has("binary") ? "binary" : false),
  })
  /** What each open connection leaves behind it, settled once it is gone. */
  readonly #open = new Set<Promise<void>>()

  constructor(console: PonosConsole) {
    this.#console = console
  }

  /** Stand on that server's upgrades: with no listener there, Node closes each one unanswered. */
  watch(server: Server): void {
    server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      // A connection that breaks while it is being looked at.
      socket.on("error", () => socket.destroy())
      this.#knocked(request, socket, head).catch((error: unknown) => {
        this.#console.journal("a WebSocket failed", error instanceof Error ? error : new Error(String(error)))
        socket.destroy()
      })
    })
  }

  /** Close what is open, and wait for its shells to leave. */
  async close(): Promise<void> {
    for (const client of this.#sockets.clients) client.terminate()
    await Promise.all(this.#open)
  }

  async #knocked(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const asking = askingOf(this.#console, request)
    const { pathname, searchParams } = asking.url
    const door = PATHS.get(pathname)
    const why = door ? refusal(asking) : "no such door"
    if (!door || why) return this.#refuse(socket, pathname, why)
    if (!this.#console.passes.redeem(searchParams.get("pass") ?? "", door)) {
      return this.#refuse(socket, pathname, "no pass, or a spent one")
    }
    if (door === "desktop") {
      const screen = await this.#screen()
      if (!screen) return this.#refuse(socket, pathname, "the desktop does not answer")
      this.#accept(request, socket, head, (client) => relayed(client, screen), async () => void screen.destroy())
      return
    }
    const size = (name: string, otherwise: number) => {
      const written = searchParams.get(name) ?? ""
      return /^\d+$/.test(written) ? Number(written) : otherwise
    }
    const { config, machine } = this.#console
    const shell = new Shell(machine.environment, config.runner.workspace_root, { columns: size("columns", 80), rows: size("rows", 24) })
    try {
      await shell.started()
    } catch (error) {
      return this.#refuse(socket, pathname, `no shell: ${error instanceof Error ? error.message : String(error)}`)
    }
    this.#accept(request, socket, head, (client) => typed(client, shell), () => shell.end())
  }

  /** Before it is accepted: the browser gets a 403, and the page an error. */
  #refuse(socket: Duplex, path: string, why: string): void {
    // The address is whoever knocks' to write: one refusal, one line.
    const said = path.replace(/\p{Cc}/gu, "").slice(0, 200)
    this.#console.journal(`WebSocket ${said} refused — ${why}`)
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
  }

  /** `over` is run once, however the connection ends — one the handshake refused included. */
  #accept(request: IncomingMessage, socket: Duplex, head: Buffer, open: (client: WebSocket) => void, over: () => Promise<void>): void {
    const ended = new Promise<void>((gone) => socket.once("close", () => gone(over()))).finally(() => this.#open.delete(ended))
    this.#open.add(ended)
    // Gone while its other side was being reached: nobody will say so again.
    if (socket.destroyed) return void socket.emit("close")
    this.#sockets.handleUpgrade(request, socket, head, (client) => {
      kept(client)
      open(client)
    })
  }

  #screen(): Promise<Socket | null> {
    const address = desktopAddress(this.#console.config.machine.desktop)
    if (!address) return Promise.resolve(null)
    return new Promise((answered) => {
      const screen = connect(address)
      const late = setTimeout(() => screen.destroy(), CONNECTING)
      const settle = (found: Socket | null) => {
        clearTimeout(late)
        answered(found)
      }
      screen.once("connect", () => settle(screen))
      // Heard for as long as it lives: a screen that breaks closes, and that is what is acted on.
      screen.on("error", () => {})
      screen.once("close", () => settle(null))
    })
  }
}

/** The request of a WebSocket, as the guard reads any other. */
function askingOf(console: PonosConsole, { headers, socket, url = "/" }: IncomingMessage): Asking {
  const said = new Headers()
  for (const [name, value] of Object.entries(headers)) said.set(name, Array.isArray(value) ? value.join(", ") : (value ?? ""))
  // Only ever a path here: what is anything else is no door of ours.
  const address = new URL("http://console/")
  const [path = "", ...query] = url.split("?")
  if (PATHS.has(path)) address.pathname = path
  address.search = query.join("?")
  return new Asking(console, new Request(address, { headers: said }), socket.remoteAddress ?? "")
}

/** Why this request opens neither door, "" when it may. */
function refusal(asking: Asking): string {
  if (!asking.hostIsOurs()) return "not served under that name"
  if (asking.throughFunnel()) return "through Funnel"
  if (!asking.header("Origin") || !asking.sameOrigin()) return "not opened by the console's page"
  if (!asking.authorised()) return "not signed in"
  if (!asking.may("admin")) return `a ${asking.role} may not`
  if (!asking.isPrivate()) return `${asking.address()} is neither this machine nor the tailnet`
  return ""
}

/** Ended when the other side stops answering: a shell would outlive a laptop that was closed. */
function kept(client: WebSocket): void {
  let heard = true
  const pulse = setInterval(() => {
    if (!heard) return client.terminate()
    heard = false
    client.ping()
  }, PULSE)
  client.on("pong", () => {
    heard = true
  })
  client.on("close", () => clearInterval(pulse))
  client.on("error", () => client.terminate())
}

/** Send it: resolved at once, or once it has gone when too much was waiting already. */
function sent(client: WebSocket, bytes: Buffer): Promise<void> {
  return new Promise((over) => {
    const full = client.bufferedAmount > HELD_BACK
    client.send(bytes, () => over())
    if (!full) over()
  })
}

function bytesOf(data: WebSocket.RawData): Buffer {
  if (Buffer.isBuffer(data)) return data
  return Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data)
}

/** noVNC's side and the VNC server's, each closed with the other. */
function relayed(client: WebSocket, screen: Socket): void {
  client.on("message", (data) => {
    if (screen.write(bytesOf(data))) return
    client.pause()
    screen.once("drain", () => client.resume())
  })
  client.on("close", () => screen.destroy())
  screen.on("close", () => client.close())
  screen.on("data", (bytes: Buffer) => {
    screen.pause()
    void sent(client, bytes).then(() => screen.resume())
  })
}

/**
 * What the page types comes as binary frames, written as they are; a text frame is the page
 * saying its size. What the shell writes goes back as binary frames.
 */
function typed(client: WebSocket, shell: Shell): void {
  client.on("message", (data, binary) => {
    if (!binary) {
      const size = sizeIn(bytesOf(data).toString())
      if (size) shell.resize(size)
      return
    }
    client.pause()
    void shell.type(bytesOf(data)).then(() => client.resume())
  })
  void (async () => {
    try {
      for await (const bytes of shell.output) await sent(client, bytes)
    } finally {
      client.close()
    }
  })().catch(() => client.terminate())
}

/** `{"resize": [columns, rows]}`, or null. */
function sizeIn(said: string): { columns: number; rows: number } | null {
  try {
    const { resize } = JSON.parse(said) as { resize?: unknown }
    if (!Array.isArray(resize) || resize.length !== 2) return null
    const [columns, rows] = resize.map(Number)
    return columns && rows ? { columns, rows } : null
  } catch {
    return null
  }
}
