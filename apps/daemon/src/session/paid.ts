/**
 * The one door every session of a run goes through — `base._paid`.
 *
 * What it cost is written down before anything else: the sessions that name a ticket or
 * classify it, and the one whose ticket never got as far as its line, were paid for too, and
 * the day's limit counts them. Its handle is on disk the moment it starts, for a runner
 * started meanwhile to find.
 */

import type { StreamEvent } from "@ponos/core"
import { type Ledger, type Masking, type Spending, trackSession, untrackSession } from "@ponos/db"

import type { Desk } from "../desk.ts"
import { log } from "../log.ts"
import { leaseDesktop } from "../orca.ts"
import { drainQueue } from "../steering.ts"
import { watchStop } from "../stopping.ts"
import { workersEnvironment } from "./environment.ts"
import { type Handle, handleRecord } from "./handle.ts"
import type { Launch } from "./launch.ts"
import type { Outcome } from "./outcome.ts"
import { adoptSession, runSession } from "./run.ts"

export interface PaidDesk extends Pick<Desk, "board" | "config" | "dryRun"> {
  readonly ledger: Pick<Ledger, "comment">
  readonly masking: Masking
  readonly spending: Pick<Spending, "spend">
  /** How many test workers a session launched now may start: its share of the cores. */
  workers: () => number
  /** The tickets whose own session is followed right now: what a restart may leave in flight. */
  readonly following: Set<string>
}

export interface Paying extends Omit<Launch, "masking" | "signed"> {
  /** The share its prompt already says; 0 to be given one now. */
  workers?: number
  onEvent?: ((event: StreamEvent) => void) | undefined
  /** The ticket's job, for its own session: the one a restart carries on, and one corrects while it runs. */
  record?: string
  /** One an earlier runner started: followed to its end, and nothing started. */
  adopted?: Handle | null
}

/** Run a session for that ticket, one the console can end. Throws `NotStarted` when it could not begin. */
export async function paid(desk: PaidDesk, ticket: string, asked: Paying): Promise<Outcome> {
  const { board, config, dryRun, masking, spending } = desk
  const { workers = 0, onEvent, record = "", adopted, ...launch } = asked
  const watch = watchStop(ticket)
  const followed = { onEvent, stop: watch.asked }
  const started = adopted ? [adopted.session] : []
  if (record) desk.following.add(ticket)
  // Orca is given back once the session is over; one taken back takes its lease again.
  const desktop = await leaseDesktop(adopted ? adopted.log.replace(/\.jsonl$/, ".guards.json") : (launch.guard ?? ""))
  try {
    const outcome = await (adopted
      ? adoptSession(adopted, masking, followed)
      : runSession(
          {
            steerable: record !== "",
            ...launch,
            masking,
            signed: config.claude.attribution,
            // Under what the caller gives: a key of the project's vault by one of these names is its choice.
            environment: { ...workersEnvironment(workers || desk.workers()), ...launch.environment },
          },
          {
            ...followed,
            track: (handle) => {
              started.push(handle.session)
              void desktop.follow(handle.pid)
              if (!dryRun) trackSession(board, { session: handle.session, ticket, handle: handleRecord(handle), job: record })
            },
          },
        ))
    spending.spend(outcome.cost, ticket)
    return outcome
  } finally {
    await desktop.release()
    watch.end()
    desk.following.delete(ticket)
    for (const session of started) {
      untrackSession(board, session)
      keepUnread(desk, ticket, session)
    }
  }
}

/** A message the session ended without reading goes where it always went: under the ticket. */
function keepUnread({ dryRun, ledger }: PaidDesk, ticket: string, session: string): void {
  for (const { comment } of drainQueue(session)) {
    if (!comment || dryRun) continue
    try {
      ledger.comment(ticket, comment)
    } catch (error) {
      log.warning(`${ticket}: a message was not kept: ${String(error)}`)
    }
  }
}
