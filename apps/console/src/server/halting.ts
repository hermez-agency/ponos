/** Ponos paused and resumed, as a whole — `web/halting.py`. */

import { STATUS } from "@ponos/core"
import { beginPause, currentPause, endPause, getTicket, listTickets, pauseStopped } from "@ponos/db"

import type { PonosConsole } from "./console.ts"

/** Whether Ponos is paused, since when, by whom, until when, and how many ready tickets wait. */
export function haltView({ board, state }: PonosConsole) {
  return { pause: currentPause(state), ready: listTickets(board, { status: STATUS.ready }).length }
}

/** Each of these tickets moved, side by side; those that were. One that could not be is said, and left. */
async function moved(console: PonosConsole, ids: readonly string[], column: string, seen: string): Promise<string[]> {
  const done = await Promise.all(
    ids.map(async (id) => {
      try {
        await console.tickets.setStatus(id, column, seen)
        return [id]
      } catch (error) {
        console.journal(`${id}: not moved to ${column} with the pause: ${error instanceof Error ? error.message : ""}`)
        return []
      }
    }),
  )
  return done.flat()
}

/**
 * Pause Ponos, or change the pause in force — and, `now`, the sessions in flight too. Written
 * before anything is stopped: the daemon must not hand a freed place to the next ticket.
 */
export async function pauseRunner(console: PonosConsole, given: { mode: string; until: string; by: string }) {
  const { board, state, daemon } = console
  const { mode } = beginPause(state, given)
  daemon.wake()
  if (mode === "now") {
    const going = listTickets(board, { status: STATUS.running }).map((ticket) => ticket.id)
    pauseStopped(state, await moved(console, going, "paused", STATUS.running))
  }
  return haltView(console)
}

/** End the pause: the tickets it stopped back in Ready, and the daemon woken. */
export async function resumeRunner(console: PonosConsole) {
  const { board, state, daemon } = console
  // Only a ticket still where the pause put it: one moved by hand since stays.
  const waiting = (endPause(state)?.stopped ?? []).filter((id) => getTicket(board, id)?.status === STATUS.paused)
  await moved(console, waiting, "ready", STATUS.paused)
  daemon.wake()
  return haltView(console)
}
