/**
 * When a ticket may be acted on — `board._moment`.
 *
 * **A date on a ticket means “not before this moment”, wherever it is written.** The ready
 * column, the validated one and the calendar all ask this one question: two readings of a date
 * that drifted apart would be a bug nobody would ever find.
 */

import { networkAttempts, scheduledFor, type TicketRecord } from "@ponos/db"
import type { Database } from "@ponos/db"

import { reachable } from "../resources.ts"

const PROBE_EVERY = 60_000

/** The network, asked at most once a minute however many tickets are waiting on it. */
export function networkProbe(ask: () => Promise<boolean> = reachable): () => Promise<boolean> {
  let asked = -Infinity
  let answer = Promise.resolve(true)
  return () => {
    // The process's own clock: a machine just booted has not been asked anything yet.
    if (performance.now() - asked > PROBE_EVERY) {
      asked = performance.now()
      answer = ask()
    }
    return answer
  }
}

/**
 * The moment, null for a ticket that carries no date. One put back in line by a cut of the
 * network waits for it too: a session is paid for by the minute, and would die on it again.
 */
export async function momentOf(
  board: Database,
  { id, scheduled }: Pick<TicketRecord, "id" | "scheduled">,
  answers: () => Promise<boolean>,
): Promise<Date | null> {
  const moment = scheduledFor(scheduled)
  if (moment && moment > new Date()) return moment
  if (networkAttempts(board, id) > 0 && !(await answers())) return new Date(Date.now() + 60_000)
  return moment
}
