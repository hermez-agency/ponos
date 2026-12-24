/**
 * What the console asks of the daemon, and nothing more: the one place its routes meet a
 * process that is not theirs.
 *
 * The board is in `ponos.db`, so an order given while no daemon is there is not lost: it
 * finds the ticket at its next look. Ending a session is another matter — only who holds it
 * can — and the sessions are not ported yet: until they are, it is refused, in words.
 */

import { request } from "node:http"
import { join } from "node:path"

import { Refusal } from "./answers.ts"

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
  return {
    wake: () => {
      const asking = request({ socketPath, path: "/wake", method: "POST", timeout: 2000 })
      asking.on("response", (answer) => answer.resume())
      asking.on("timeout", () => asking.destroy())
      asking.on("error", () => {}) // No daemon behind this console: the board waits for one.
      asking.end()
    },
    stop: () => Promise.reject(new Refusal(501, "this daemon cannot stop a session in progress yet")),
  }
}
