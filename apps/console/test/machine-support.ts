/** The machine's page, on a throwaway home: a console in this process, a VNC server that is not one. */

import { chmodSync, mkdirSync, writeFileSync } from "node:fs"
import { createServer, type Socket } from "node:net"
import { join } from "node:path"

import { installation } from "@ponos/core/agent"
import { onTestFinished } from "vitest"
import { WebSocket } from "ws"

import { home } from "../../../packages/db/test/support.ts"
import type { serve as Serve } from "../src/server.ts"
import type { PonosConsole } from "../src/server/console.ts"
import { ask } from "./support.ts"

const built = new URL("../dist/", import.meta.url)
const { serve } = (await import(/* @vite-ignore */ new URL("server/server.js", built).href)) as { serve: typeof Serve }

export const TOKEN = "a-token-somebody-chose"
export const KEY = { Authorization: `Bearer ${TOKEN}` }

/** An executable of the case's own, first and alone in its `PATH`. */
export function program(folder: string, name: string, source: string): void {
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, name), source)
  chmodSync(join(folder, name), 0o755)
}

export interface Machine {
  at: ReturnType<typeof home>
  address: string
  console: PonosConsole
  close: () => Promise<void>
}

/** A console listening until the end of the case; `keys` are its environment's. */
export async function machine(configuration = "", keys: Record<string, string> = {}): Promise<Machine> {
  const at = home()
  writeFileSync(join(at.config, "config.toml"), configuration)
  // What the terminal needs of the system, and nothing that could be this machine's own.
  const tools = { PATH: `${at.environment["PATH"]}:/usr/bin:/bin`, SHELL: "/bin/sh" }
  const environment = { ...at.environment, ...tools, PONOS_WEB_TOKEN: TOKEN, ...keys }
  const serving = await serve({
    assets: new URL("client", built).pathname,
    machine: installation(environment),
    port: 0,
    say: () => {},
  })
  if (typeof serving === "number") throw new Error("the console did not listen")
  let open = true
  const close = async () => {
    if (open) await serving.close()
    open = false
  }
  onTestFinished(close)
  return { at, address: serving.address, console: serving.console, close }
}

/** Confirm a door: the pass its WebSocket carries. */
export async function passFor({ address }: Pick<Machine, "address">, body: Record<string, string>): Promise<string> {
  const { body: said, status } = await ask(address, "POST", "/api/machine/open", { headers: KEY, body })
  if (status !== 200) throw new Error(JSON.stringify(said))
  return (said as { pass: string }).pass
}

export interface Knock {
  headers?: Record<string, string>
  protocols?: string[]
}

/** Open a WebSocket as the console's page does; the status it is refused with, or the socket. */
export function knock(address: string, path: string, { headers = {}, protocols = [] }: Knock = {}): Promise<number | WebSocket> {
  const said = { Origin: address, ...KEY, ...headers }
  const given = Object.fromEntries(Object.entries(said).filter(([, value]) => value !== ""))
  const socket = new WebSocket(address.replace("http", "ws") + path, protocols, { headers: given })
  onTestFinished(() => socket.terminate())
  return new Promise((answered, failed) => {
    socket.once("open", () => {
      // What comes with the first packet waits for `heard`.
      socket.pause()
      answered(socket)
    })
    socket.once("unexpected-response", (_, answer) => {
      answered(answer.statusCode ?? 0)
      socket.terminate()
    })
    socket.on("error", failed)
  })
}

export async function opened(address: string, path: string, how?: Knock): Promise<WebSocket> {
  const socket = await knock(address, path, how)
  if (typeof socket === "number") throw new Error(`refused: ${socket}`)
  return socket
}

/** What came through a WebSocket, and a wait for some of it. */
export function heard(socket: WebSocket) {
  let said = ""
  const waiting = new Set<() => void>()
  socket.on("message", (data: Buffer) => {
    said += String(data)
    for (const look of waiting) look()
  })
  socket.resume()
  const until = (expected: string | RegExp) =>
    new Promise<string>((over, failed) => {
      const late = setTimeout(() => failed(new Error(`never heard ${String(expected)} in ${JSON.stringify(said)}`)), 8000)
      const look = () => {
        if (typeof expected === "string" ? !said.includes(expected) : !expected.test(said)) return
        clearTimeout(late)
        waiting.delete(look)
        over(said)
      }
      waiting.add(look)
      look()
    })
  return { until, all: () => said }
}

/** A VNC server that says who it is, and gives back what it is told. */
export async function screen(): Promise<{ port: number; connections: Set<Socket> }> {
  const connections = new Set<Socket>()
  const server = createServer((socket) => {
    connections.add(socket)
    socket.once("close", () => connections.delete(socket))
    socket.on("error", () => {})
    socket.write("RFB 003.008\n")
    socket.on("data", (bytes) => socket.write(bytes))
  })
  await new Promise<void>((over) => server.listen(0, "127.0.0.1", over))
  onTestFinished(() => {
    for (const socket of connections) socket.destroy()
    server.close()
  })
  return { port: (server.address() as { port: number }).port, connections }
}
