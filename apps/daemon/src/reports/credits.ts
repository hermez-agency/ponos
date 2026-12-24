/**
 * A ticket stopped by what is around it — no credit left, a cut of the network — put back in
 * the column it came from, `reports.py`.
 *
 * Neither a success nor a failure: nothing was wrong with the ticket, so no question is asked
 * and nobody's phone rings about it. The tick *Waiting for credit* is what says why it is
 * sitting there, and what lets its session be resumed.
 */

import { MARKS, titleOf } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import { type HistoryEntry, networkAttempts, networkRetried, type TicketRecord } from "@ponos/db"

import { LOGIN, providerOf } from "../provider.ts"
import type { Outcome } from "../session/outcome.ts"
import { sessionValue, setColumns } from "./columns.ts"
import { comment } from "./comments.ts"
import type { CreditDesk, ReportsDesk } from "./desk.ts"
import { signedOut } from "./sign-in.ts"
import { announce } from "./tell.ts"
import { clock, localMinute } from "./time.ts"

/** Minutes before each new try of a ticket the network cut; the last one repeats. */
const NETWORK_WAITS = [5, 15, 45]

/** `wait_for_credits`, for the one provider whose credits come in windows: a key is billed as it goes. */
export function waitsForCredits(config: Config): boolean {
  return config.runner.wait_for_credits && providerOf(config) === "cli"
}

/** Did this session die on the subscription's quota, and do we wait? Told not to, it is a failure. */
export function outOfCredit({ config }: Pick<ReportsDesk, "config">, { exhausted }: Outcome): boolean {
  return exhausted && waitsForCredits(config)
}

/** Put the runner to sleep until the credits come back. Said here, once: what follows is silent. */
export function holdCredits(desk: CreditDesk, outcome: Outcome): void {
  if (!outOfCredit(desk, outcome)) return
  if (outcome.signedOut) return signedOut(desk)
  desk.waits.hold("spent", outcome.resetsAt)
  const when = clock(outcome.resetsAt)
  desk.say(`  ⏸ out of credit — nothing is run until ${when}`)
  announce(desk, desk.voice.say("out-of-credit"), desk.voice.say("out-of-credit-detail", { when }))
}

/**
 * Back in `status`: ready for a ticket, validated for a publication, whose decision is taken.
 * Its session goes with it, and may not be the one the claim wrote.
 */
export function requeue(
  desk: ReportsDesk,
  ticket: TicketRecord,
  status: string,
  outcome: Outcome,
  { home = "", note = "" } = {},
): HistoryEntry {
  const { voice } = desk
  const when = clock(outcome.resetsAt)
  // A sign-in that expired has no hour to give: the ticket waits for one.
  const why = outcome.signedOut
    ? voice.say("signed-out-back", { status, command: LOGIN })
    : voice.say("credits-out", { status, when })
  desk.say(`    ⏸ ${titleOf(ticket)} — ${why}`)
  setColumns(desk, ticket, { status, waiting: true, session: sessionValue(desk, outcome.session, home) })
  comment(desk, ticket, voice.report(voice.verdict("waiting", why), note))
  return {
    ticket: titleOf(ticket),
    id: ticket.id,
    status: "waiting",
    reason: outcome.signedOut ? "signed out of Claude" : `out of credit until ${when}`,
  }
}

/**
 * The same after a cut of the network, dated a little later: the queue's own "not before" is
 * what holds it. Null when it was no cut, or one more than `runner.network_retries`: the
 * caller then ends the ticket on its real cause.
 */
export function networkRetry(
  desk: ReportsDesk,
  ticket: TicketRecord,
  status: string,
  outcome: Outcome,
  home = "",
): HistoryEntry | null {
  const limit = desk.config.runner.network_retries
  if (!outcome.network || limit <= 0 || desk.dryRun) return null
  if (networkAttempts(desk.board, ticket.id) >= limit) return null
  const count = networkRetried(desk.board, ticket.id)
  const minutes = NETWORK_WAITS.at(Math.min(count, NETWORK_WAITS.length) - 1) ?? 0
  const until = Date.now() / 1000 + minutes * 60
  const why = desk.voice.say("network-retry", { when: clock(until), count, limit })
  desk.say(`    ↩ ${titleOf(ticket)} — ${why}`)
  const session = sessionValue(desk, outcome.session, home)
  setColumns(desk, ticket, { status, waiting: true, scheduled: localMinute(until), session })
  comment(desk, ticket, `${MARKS.requeued} ${why}`)
  return {
    ticket: titleOf(ticket),
    id: ticket.id,
    status: "network-retry",
    reason: why,
    session: outcome.session,
    seconds: Number(outcome.seconds.toFixed(1)),
    cost_usd: outcome.cost,
  }
}
