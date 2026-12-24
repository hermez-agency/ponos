/**
 * One ticket's work, so that whatever it throws is that ticket's alone, and the line its run
 * ends on — `reports.py`.
 *
 * A pass runs several tickets at once: an error of one used to end the pass, and leave the
 * others with nobody to report them. Here it fails *as a ticket*. And if even that cannot be
 * written, because the board is what is down, the result is still handed back.
 */

import { DONE_HEADINGS, doneSection, firstLine, historyLine, pageReport, titleOf } from "@ponos/core"
import { endedRunsOf, type HistoryEntry, release, type TicketRecord } from "@ponos/db"

import { log } from "../log.ts"
import { isRefusal, type ReportsDesk } from "./desk.ts"
import { fail } from "./endings.ts"

/** The network went away under a ticket, which has done nothing wrong: it is marked nothing. */
export class Unreachable extends Error {}

/** What a ticket's work came to, as opposed to the job a preparation hands back. */
const isResult = (value: unknown): value is HistoryEntry | null =>
  value === null || (typeof value === "object" && "status" in value && "ticket" in value && typeof value.ticket === "string")

const describe = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${firstLine(error)}` : firstLine(error)

export async function guarded<T>(
  desk: ReportsDesk,
  ticket: TicketRecord,
  work: () => Promise<T>,
): Promise<T | HistoryEntry | null> {
  let result: T | HistoryEntry | null
  try {
    result = await work()
  } catch (error) {
    if (error instanceof Unreachable) return interrupted(desk, ticket, error)
    result = crashed(desk, ticket, error)
  }
  if (isResult(result)) endJournal(desk, ticket, result)
  return result
}

/**
 * Left where it is: the sweep of the first pass that reaches the board puts it back in ready,
 * and its branch is picked up. Its claim is kept, since a publication found half-way has to
 * be asked about rather than sent again.
 */
function interrupted(desk: ReportsDesk, ticket: TicketRecord, error: Unreachable): null {
  desk.say(
    `    ⏸ ${titleOf(ticket)} — unreachable (${firstLine(error)}); not marked failed, the next pass carries on`,
  )
  endJournal(desk, ticket, { status: "interrupted", reason: "network" })
  return null
}

function crashed(desk: ReportsDesk, ticket: TicketRecord, error: unknown): HistoryEntry {
  log.error(`${titleOf(ticket)} crashed: ${stackOf(error)}`)
  const detail = describe(error)
  release(desk.board, ticket.id)
  const code = "runner.crashed"
  try {
    return fail(desk, ticket, { code, reason: desk.voice.say("crashed"), detail })
  } catch (unwritten) {
    log.error(`${titleOf(ticket)}: the failure could not be written: ${stackOf(unwritten)}`)
    desk.say(`    ✗ ${titleOf(ticket)} — ${detail}, and the failure could not be written: ${firstLine(unwritten)}`)
    return { ticket: titleOf(ticket), id: ticket.id, status: "failed", reason: detail, code }
  }
}

const stackOf = (error: unknown): string => (error instanceof Error ? (error.stack ?? error.message) : String(error))

/** The endings of a run that did no work: the last report that did stays the ticket's. */
const UNWORKED = ["waiting", "requeued", "interrupted", "network-retry"]

/**
 * The run this ticket's session opened, closed on what the ticket came to: a session that
 * ended well and committed nothing is a blocked ticket, and its run says so. A piece of work
 * that ran no session has no run to close.
 */
export function endJournal(desk: ReportsDesk, ticket: TicketRecord, result: HistoryEntry | null): void {
  const { board, dryRun, journals, voice } = desk
  const open = journals.get(ticket.id)
  if (!open) return
  journals.delete(ticket.id)
  const said = (name: string): string => (typeof result?.[name] === "string" ? result[name] : "")
  const status = said("status") || "done"
  const pullRequest = said("pull_request") || said("merged")
  const reason = said("reason")
  const own = pageReport(voice, {
    status,
    // The session's own sentence when it ended on one, the runner's when something else stopped it.
    summary: status === "done" ? open.summary : reason || open.summary,
    pullRequest: pullRequest.startsWith("http") ? pullRequest : "",
    answer: open.answer,
    caveats: open.caveats,
  })
  const earlier = UNWORKED.includes(status) ? endedRunsOf(board, ticket.id).findLast((run) => run.report)?.report : ""
  const report = earlier || own
  open.run.end(status, { reason: pullRequest || reason || open.summary, code: said("code"), report })
  if (!dryRun) writeDone(desk, ticket, report)
}

/**
 * The ticket's part « What was done », written again from the journal: the last report, then a
 * line per run. Replaced and never appended to. How many blocks were written; a page that
 * refuses costs the ticket nothing, unless `strict`: the part is then the deliverable.
 */
export function writeDone(
  { board, config, ledger, say, voice }: ReportsDesk,
  ticket: TicketRecord,
  report: string,
  { strict = false } = {},
): number {
  try {
    const history = endedRunsOf(board, ticket.id).map((run) => historyLine(voice, run, config.web.url))
    return ledger.replaceSection(ticket.id, DONE_HEADINGS, doneSection(voice, report, history))
  } catch (error) {
    if (strict || !isRefusal(error)) throw error
    say(`    ! ${titleOf(ticket)}: its part “what was done” was not written: ${error.message}`)
    return 0
  }
}
