/**
 * What the console asks of the daemon, and nothing more: the one place its routes meet a
 * process that is not theirs.
 *
 * The board is in `ponos.db`, so an order given while no daemon is there is not lost: it
 * finds the ticket at its next look. Ending a session is another matter: only who holds it
 * can. With no daemon to do it the session may well go on, held by its tether, so it is
 * refused, in words, rather than the ticket moved from under it.
 */

import { request } from "node:http"
import { join } from "node:path"
import { text } from "node:stream/consumers"

import { Refusal } from "./answers.ts"

/** In ms: a session has a minute to go, and a worktree a container filled takes its time to empty. */
const PATIENCE = 15 * 60_000

export type StopAction = "pause" | "abandon"

export interface Daemon {
  /** Look at the board now, rather than at the next look. Nothing, when none runs. */
  wake: () => void
  /**
   * End the session of a ticket in progress, and what it started. Answered once both are
   * gone, the worktree saved on its branch (`pause`) or removed (`abandon`).
   */
  stop: (ticket: string, action: StopAction) => Promise<void>
}

/** The daemon of this state directory, on its socket. */
export function socketDaemon(state: string): Daemon {
  const socketPath = join(state, "daemon.sock")
  const absent = "the daemon does not answer: a session in progress is stopped by it — start it, then try again"
  return {
    wake: () => {
      const asking = request({ socketPath, path: "/wake", method: "POST", timeout: 2000 })
      asking.on("response", (answer) => answer.resume())
      asking.on("timeout", () => asking.destroy())
      asking.on("error", () => {}) // No daemon behind this console: the board waits for one.
      asking.end()
    },
    stop: (ticket, action) =>
      new Promise((done, failed) => {
        const asking = request({ socketPath, path: `/stop/${ticket}/${action}`, method: "POST", timeout: PATIENCE })
        asking.on("response", (answer) => {
          text(answer).then((said) => {
            if (answer.statusCode === 204) done()
            else failed(new Refusal(500, said || "the daemon could not stop this session"))
          }, failed)
        })
        asking.on("timeout", () => asking.destroy())
        asking.on("error", () => failed(new Refusal(503, absent)))
        asking.end()
      }),
  }
}
