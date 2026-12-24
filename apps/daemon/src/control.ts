import { chmodSync, rmSync } from "node:fs"
import { createServer, request, type Server } from "node:http"

import { firstLine } from "@ponos/core"

import { isStopAction, type StopAction } from "./ending.ts"
import { log } from "./log.ts"

/**
 * How the rest of Ponos talks to the daemon: HTTP on a Unix socket of the state directory.
 *
 * The Python daemon is woken by `SIGUSR1`. Node keeps that signal for its
 * debugger: one received before a listener is there opens the inspector, which
 * runs whatever it is sent. A socket has an answer besides — whoever asks knows
 * the daemon heard. Nothing travels here but « look now », « restart » and « end this
 * session »: the board stays in `ponos.db`, so an order given while the daemon is down is
 * not lost.
 */
export interface Orders {
  wake: () => void
  reload: () => void
  /** Settled once the session is gone and its worktree dealt with: whoever asked waits for it. */
  stop: (ticket: string, action: StopAction) => Promise<void>
}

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
      orders.stop(...stop).then(
        () => answer.writeHead(204).end(),
        (error: unknown) => {
          log.error(`${stop[0]}: ${stop[1]} — ${firstLine(error)}`)
          answer.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end(firstLine(error))
        },
      )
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
