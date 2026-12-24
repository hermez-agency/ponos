/**
 * The endings that are not a result: a failure, and a question — `reports.py`.
 *
 * A blocked ticket is laid out as its **question** — what is done, why it stops, what to
 * answer — because that is what somebody has to read. A failed one opens on the reason, with
 * under it what the session said before it stopped. Both end in the blocked column.
 */

import { causeOf, knownBlock, Question, STATUS, titleOf, trim } from "@ponos/core"
import type { HistoryEntry, TicketRecord, TicketValues } from "@ponos/db"

import { measures } from "../delivery/cost.ts"
import type { Stop } from "../desk.ts"
import type { Job, Outcome } from "../session/outcome.ts"
import { setColumns } from "./columns.ts"
import { comment } from "./comments.ts"
import type { ReportsDesk } from "./desk.ts"
import { tell } from "./tell.ts"

/**
 * What a session that did not finish ends a ticket on. `code` is the runner's word for the
 * ordinary case; one cut short says so instead, or somebody would look for a question that is
 * not there.
 */
export function whyStopped(
  { config, voice }: Pick<ReportsDesk, "config" | "voice">,
  outcome: Outcome,
  code: string,
): { code: string; reason: string; detail: string } {
  if (outcome.killed) {
    const detail = voice.say("session-killed-detail", { why: outcome.killed })
    return { code: "session.killed", reason: voice.say("session-killed"), detail }
  }
  if (outcome.overBudget) {
    const limit = voice.money(config.budget.per_ticket_usd)
    const reason = voice.say("over-ticket-budget", { limit })
    return { code: "session.over-budget", reason, detail: voice.say("over-ticket-budget-detail") }
  }
  if (outcome.network) {
    return { code: "session.network", reason: voice.say("network-cut"), detail: outcome.summary || outcome.error }
  }
  const [sentence] = causeOf(code).said
  if (!sentence) throw new Error(`no sentence says ${code}`)
  return { code, reason: voice.say(sentence), detail: outcome.blocked ? outcome.summary : outcome.error }
}

/**
 * End a ticket that did not get there, and say so everywhere. Throws for a cause the
 * catalogue does not know, before anything is written: a sentence is read, never counted.
 */
export function fail(desk: ReportsDesk, ticket: TicketRecord, stop: Stop): HistoryEntry {
  const code = codeOf(stop)
  causeOf(code)
  const { reason, outcome, blocked = false } = stop
  desk.say(`    ✗ ${titleOf(ticket)} — ${reason}`)
  // A session that asked or crashed has been paid for all the same.
  const values = { status: STATUS.blocked, block: code, ...(outcome && measures(outcome)) }
  if (blocked) block(desk, ticket, stop, code, values)
  else failed(desk, ticket, stop, values)
  return {
    ticket: titleOf(ticket),
    id: ticket.id,
    status: blocked ? "blocked" : "failed",
    reason,
    code,
    ...(outcome && { seconds: Number(outcome.seconds.toFixed(1)), cost_usd: outcome.cost }),
  }
}

/**
 * The cause, more precisely than the caller's when the session named it itself — and a page
 * that stopped it in a browser profile is one of its own, told apart at a glance on the card.
 */
function codeOf({ code, blocked, question }: Stop): string {
  if (!blocked || !question || typeof question === "string") return code
  if (question.category === "browser") return "access.browser"
  return knownBlock(question.code) || code
}

function failed(desk: ReportsDesk, ticket: TicketRecord, { reason, detail, note }: Stop, values: TicketValues): void {
  const { voice } = desk
  const brief = voice.brief(voice.sentence(reason))
  tell(desk, ticket, { event: "failed", verdict: "failed", body: brief })
  setColumns(desk, ticket, values)
  comment(desk, ticket, voice.report(voice.verdict("failed", brief), voice.brief(detail), note))
}

/**
 * Nothing under the question says how to answer: the question does, by its kind. A note, and
 * a detail the question does not already say, go under a blank line, where `askedIn` does not
 * look.
 */
function block(desk: ReportsDesk, ticket: TicketRecord, stop: Stop, code: string, values: TicketValues): void {
  const { voice } = desk
  const { reason, detail, note } = stop
  const laidOut = typeof stop.question === "object" ? stop.question : null
  const question = laidOut ?? Question.parse({ ask: trim(String(stop.question ?? "")) || voice.sentence(reason) })
  const told = voice.question(question)
  const done = voice.brief(question.done)
  tell(desk, ticket, {
    event: "blocked",
    verdict: "blocked",
    body: [done, ...told].filter(Boolean).join("\n"),
    ask: true,
    code,
    summary: question.ask,
  })
  setColumns(desk, ticket, values)
  // A question laid out says all its RESULT line did; a plain one may leave a detail out.
  const under = laidOut ? "" : voice.brief(detail)
  const report = voice.report(voice.verdict("blocked", done), ...told)
  comment(desk, ticket, voice.paragraphs(report, under === voice.brief(question.ask) ? "" : under, note))
}

/** Where to look when the report was not enough: said under a run that failed, and on no other day. */
export function filed({ voice }: Pick<ReportsDesk, "voice">, job: Job, outcome: Outcome, ...rest: string[]): string {
  return voice.paragraphs(voice.trace(`claude --resume ${outcome.session}`, outcome.log, job.sessionHome), ...rest)
}
