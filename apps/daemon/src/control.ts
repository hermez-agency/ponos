import { chmodSync, rmSync } from "node:fs"
import { createServer, request, type Server, type ServerResponse } from "node:http"

import { text } from "node:stream/consumers"

import { firstLine, Invalid } from "@ponos/core"
import { NotFound } from "@ponos/db"

import { isStopAction, type StopAction } from "./ending.ts"
import { log } from "./log.ts"

/**
 * How the rest of Ponos talks to the daemon: HTTP on a Unix socket of the state directory.
 *
 * The Python daemon is woken by `SIGUSR1`. Node keeps that signal for its
 * debugger: one received before a listener is there opens the inspector, which
 * runs whatever it is sent. A socket has an answer besides — whoever asks knows
 * the daemon heard. What travels here is « look now », « restart », « end this session », and
 * what the console asks that takes a session or GitHub (`asks.ts`): the board stays in `ponos.db`, so an order given while the daemon is down is
 * not lost.
 */
export interface Orders {
  wake: () => void
  reload: () => void
  /** Settled once the session is gone and its worktree dealt with: whoever asked waits for it. */
  stop: (ticket: string, action: StopAction) => Promise<void>
  /** By the path each is asked at. */
  asks: Readonly<Record<string, Ask>>
  /** Those that say what happens while they are answered. */
  streams: Readonly<Record<string, Stream>>
}

/** Something asked that is answered: its body and its answer are JSON. */
export type Ask = (given: Readonly<Record<string, unknown>>) => Promise<unknown>

/**
 * Something that takes minutes, told as it goes: what it tells, then what it came to. `gone` is
 * aborted when whoever asked hung up.
 */
export type Stream = (given: Readonly<Record<string, unknown>>, tell: (event: unknown) => void, gone: AbortSignal) => Promise<unknown>

/** A line of a stream's answer: an event, and at the end what it came to or why it did not. */
export type StreamLine = { event: unknown } | { done: unknown } | { failed: string }

/** Asked at the wrong moment: already being done, or out of credit. */
export class NotNow extends Error {}

export type Order = "wake" | "reload"

/** The ticket and what to do of it, as the path of a `stop` says them; null when it is not one. */
function stopOf(path: string): [string, StopAction] | null {
  const [, ticket = "", action = ""] = /^stop\/([0-9a-f]{32})\/([a-z]+)$/.exec(path) ?? []
  return ticket && isStopAction(action) ? [ticket, action] : null
}

/**
 * Listen for orders. Called once the scheduler's lock is held: a socket file
 * already there is then a dead daemon's, and is replaced.
 */
export async function listen(socket: string, orders: Orders): Promise<Server> {
  rmSync(socket, { force: true })
  const server = createServer((asked, answer) => {
    const order = asked.method === "POST" ? (asked.url ?? "").slice(1) : ""
    const stop = stopOf(order)
    if (stop) {
      orders.stop(...stop).then(() => answer.writeHead(204).end(), refuse(answer, order))
      return
    }
    const ask = Object.hasOwn(orders.asks, order) ? orders.asks[order] : undefined
    if (ask) {
      const said = (found: unknown) => answer.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(found))
      text(asked).then((body) => ask(JSON.parse(body))).then(said, refuse(answer, order))
      return
    }
    const stream = Object.hasOwn(orders.streams, order) ? orders.streams[order] : undefined
    if (stream) {
      text(asked).then((body) => streamed(answer, stream, JSON.parse(body))).catch(refuse(answer, order))
      return
    }
    const known = order === "wake" || order === "reload"
    if (known) orders[order]()
    answer.writeHead(known ? 202 : 404).end()
  })
  await new Promise<void>((ready, failed) => {
    server.once("error", failed)
    server.listen(socket, ready)
  })
  chmodSync(socket, 0o600)
  return server
}

/**
 * Answer line by line. The head goes at once: whoever asked then knows the work is held, and
 * that it can be stopped.
 */
async function streamed(answer: ServerResponse, stream: Stream, given: Readonly<Record<string, unknown>>): Promise<void> {
  const gone = new AbortController()
  answer.on("close", () => gone.abort())
  const write = (line: StreamLine) => void answer.write(`${JSON.stringify(line)}\n`)
  const work = stream(given, (event) => write({ event }), gone.signal)
  answer.writeHead(200, { "Content-Type": "application/x-ndjson" }).flushHeaders()
  try {
    write({ done: await work })
  } catch (error) {
    log.error(`a conversation's turn failed: ${firstLine(error)}`)
    write({ failed: firstLine(error) })
  }
  answer.end()
}

/** Say why, with the status the console hands on. */
function refuse(answer: ServerResponse, order: string): (error: unknown) => void {
  return (error) => {
    const status = error instanceof Invalid ? 400 : error instanceof NotFound ? 404 : error instanceof NotNow ? 409 : 500
    if (status === 500) log.error(`${order} — ${firstLine(error)}`)
    answer.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" }).end(firstLine(error))
  }
}

/** Give an order; false when no daemon is there to take it. */
export function tell(socket: string, order: Order): Promise<boolean> {
  return new Promise((said) => {
    const asking = request({ socketPath: socket, path: `/${order}`, method: "POST", timeout: 2000 })
    asking.on("response", (answer) => {
      answer.resume()
      said(answer.statusCode === 202)
    })
    asking.on("timeout", () => asking.destroy())
    asking.on("error", () => said(false))
    asking.end()
  })
}
