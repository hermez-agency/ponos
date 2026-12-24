import { chmodSync, rmSync } from "node:fs"
import { createServer, request, type Server } from "node:http"

/**
 * How the rest of Ponos talks to the daemon: HTTP on a Unix socket of the state directory.
 *
 * The Python daemon is woken by `SIGUSR1`. Node keeps that signal for its
 * debugger: one received before a listener is there opens the inspector, which
 * runs whatever it is sent. A socket has an answer besides — whoever asks knows
 * the daemon heard. Nothing travels here but « look now » and « restart »: the
 * board stays in `ponos.db`, so an order given while the daemon is down is not lost.
 */
export interface Orders {
  wake: () => void
  reload: () => void
}

export type Order = keyof Orders

/**
 * Listen for orders. Called once the scheduler's lock is held: a socket file
 * already there is then a dead daemon's, and is replaced.
 */
export async function listen(socket: string, orders: Orders): Promise<Server> {
  rmSync(socket, { force: true })
  const server = createServer((asked, answer) => {
    const order = asked.url?.slice(1)
    const known = asked.method === "POST" && (order === "wake" || order === "reload")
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
