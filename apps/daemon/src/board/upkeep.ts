/**
 * What the board *should* have said, from what this machine and GitHub already know —
 * `board.py`: the tickets whose wait is over, those a dead runner left claimed, those whose
 * pull request was merged by hand. Done before the queue is read, so that what it reads is true.
 */

import { firstLine, kindOf, Question, STATUS, STATUSES, subtypeFromPrefix, titleOf } from "@ponos/core"
import {
  claimed,
  dropReview,
  followedSessions,
  getTicket,
  givenUp,
  type HistoryEntry,
  interrupted,
  keepRework,
  type ListedTicket,
  listTickets,
  namedTickets,
  release as releaseClaim,
  unmet,
} from "@ponos/db"

import { followCi } from "../ci.ts"
import { pullRequestState } from "../github/pull-requests.ts"
import { claimTicket, setColumns } from "../reports/columns.ts"
import { comment } from "../reports/comments.ts"
import { isRefusal } from "../reports/desk.ts"
import { fail } from "../reports/endings.ts"
import { tell } from "../reports/tell.ts"
import { followReviews } from "../reviews.ts"
import { heldTickets } from "../stopping.ts"
import type { BoardDesk } from "./desk.ts"

/** Covers a clock that disagrees, and a ticket being moved as it is read. */
const GRACE = 120_000

/**
 * The waiting tickets whose moment has come, moved to ready — or to blocked, for one that comes
 * after a ticket somebody cancelled: that is no longer a wait but a decision. The blocks are
 * what goes into the history.
 */
export async function releaseWaiting(desk: BoardDesk): Promise<HistoryEntry[]> {
  const blocked: HistoryEntry[] = []
  for (const ticket of listTickets(desk.board, { status: STATUS.waiting })) {
    const left = unmet(ticket, (id) => getTicket(desk.board, id))
    const lost = givenUp(left)
    if (lost.length > 0) {
      if (desk.dryRun) desk.say(`  (dry run) ${titleOf(ticket)} — would be blocked: an awaited ticket was cancelled`)
      else blocked.push(blockAfter(desk, ticket, lost))
      continue
    }
    const moment = await desk.momentOf(ticket)
    if (left.length > 0 || (moment && moment > new Date())) continue
    if (desk.dryRun) desk.say(`  (dry run) ${titleOf(ticket)} — would be made ready`)
    else if (claimTicket(desk, ticket, { status: STATUS.ready })) desk.say(`  ↺ ${titleOf(ticket)} — its wait is over: ready`)
  }
  return blocked
}

function blockAfter(desk: BoardDesk, ticket: ListedTicket, lost: readonly ListedTicket[]): HistoryEntry {
  const tickets = namedTickets(lost)
  return fail(desk, ticket, {
    code: "ticket.after-cancelled",
    reason: desk.voice.say(lost.length === 1 ? "after-cancelled" : "after-cancelled-many", { tickets }),
    blocked: true,
    question: Question.parse({ ask: desk.voice.say("after-cancelled-ask", { tickets }) }),
  })
}

/** One ticket the board refuses a write of is that ticket's business: the others are seen to all the same. */
function each(desk: BoardDesk, tickets: readonly ListedTicket[], what: string, work: (ticket: ListedTicket) => boolean): number {
  return tickets.filter((ticket) => {
    try {
      return work(ticket)
    } catch (error) {
      if (!isRefusal(error)) throw error
      desk.say(`  ! ${titleOf(ticket)} — ${what}: ${firstLine(error)}`)
      return false
    }
  }).length
}

/**
 * Put back the tickets a dead runner left claimed: in progress under this machine's name, held
 * by no session of this process nor by one written down for adoption. Back to ready, but not
 * one taken for a publication: that work was already accepted, and the post may have gone out
 * just before the machine died, so it is asked about rather than done twice.
 */
export function sweep(desk: BoardDesk): number {
  const { board } = desk
  const adopted = new Set(followedSessions(board).map(({ ticket }) => ticket))
  // Those of this process too: between a session and its pull request, no session holds the run.
  const closed = interrupted(board, new Set([...heldTickets(), ...adopted, ...desk.journals.keys()]))
  if (closed > 0) desk.say(`  ↺ ${closed} run(s) left open by a dead runner, closed`)
  const running = listTickets(board, { status: STATUS.running })
  const origins = claimed(board)
  const recovered = each(desk, running, "not put back", (ticket) => {
    if (desk.claimed.has(ticket.id) || adopted.has(ticket.id) || ticket.agent !== desk.agentLabel) return false
    const edited = Date.parse(ticket.edited_at)
    const age = Number.isNaN(edited) ? 24 * 3_600_000 : Date.now() - edited
    if (age < GRACE) return false
    const origin = origins.get(ticket.id) ?? ""
    if (origin && origin !== STATUS.ready) askAbout(desk, ticket, origin)
    else putBack(desk, ticket, age)
    releaseClaim(board, ticket.id)
    return true
  })
  // A claim whose ticket is no longer in progress would hold its worktree, and turn its next
  // claim into a publication interrupted. Read again: one may have been taken meanwhile.
  const working = new Set([...running.map(({ id }) => id), ...desk.claimed, ...adopted])
  for (const orphan of claimed(board).keys()) if (!working.has(orphan)) releaseClaim(board, orphan)
  return recovered
}

function askAbout(desk: BoardDesk, ticket: ListedTicket, origin: string): void {
  const { voice } = desk
  desk.say(`  ↺ ${titleOf(ticket)} — publication interrupted, asking rather than redoing`)
  const code = "worktree.interrupted"
  const summary = voice.say("publication-interrupted", { origin })
  setColumns(desk, ticket, { status: STATUS.blocked, block: code, progress: "" })
  const asked = voice.question(Question.parse({ ask: voice.sentence(summary) }))
  comment(desk, ticket, voice.report(voice.verdict("blocked"), ...asked))
  tell(desk, ticket, { event: "blocked", verdict: "blocked", body: asked.join("\n"), ask: true, code, summary })
}

function putBack(desk: BoardDesk, ticket: ListedTicket, age: number): void {
  const { voice } = desk
  desk.say(`  ↺ ${titleOf(ticket)} — claimed but no run alive, put back`)
  // The card's line too: the run that was killed never emptied it.
  setColumns(desk, ticket, { status: STATUS.ready, progress: "" })
  const stopped = voice.say("abandoned", { minutes: voice.minutes(age / 1000) })
  comment(desk, ticket, voice.report(voice.verdict("requeued", stopped), voice.say("abandoned-requeued")))
}

/**
 * Close the tickets in review whose pull request was merged: merging is the answer, and nobody
 * should have to move the ticket by hand after it. Those still open have their checks and their
 * reviews read.
 */
export async function closeMerged(desk: BoardDesk): Promise<number> {
  const { board, github, voice } = desk
  const waiting: ListedTicket[] = []
  let closed = 0
  for (const ticket of listTickets(board, { status: STATUS.review })) {
    const url = ticket.pull_request
    if (!url.startsWith("http")) continue
    if ((await pullRequestState(github, url)) !== "MERGED") {
      waiting.push(ticket)
      continue
    }
    closed += each(desk, [ticket], "not closed", () => {
      desk.say(`  ✓ ${titleOf(ticket)} — pull request merged, moved to done`)
      setColumns(desk, ticket, { status: STATUS.done })
      comment(desk, ticket, voice.report(voice.verdict("merged", voice.pullRequest(url)), url))
      keepRework(board, ticket.id, { count: 0, baseSaid: false })
      dropReview(board, ticket.id)
      return true
    })
  }
  await followCi(desk, waiting)
  await followReviews(desk, waiting)
  return closed
}

/**
 * The code tickets whose empty sub-type their title's prefix says, and which it is. The prefix
 * and nothing else: a guess is no fact about the past. Closed ones only when `closed` says so,
 * since the statistics date a ticket closed by hand by its last edit.
 */
export function backfillSubtypes(
  desk: Pick<BoardDesk, "board" | "ledger">,
  { write = true, closed = false } = {},
): { ticket: ListedTicket; subtype: string }[] {
  const ended: readonly string[] = [STATUS.done, STATUS.cancelled]
  const status = closed ? "" : STATUSES.filter((one) => !ended.includes(one))
  return listTickets(desk.board, { status }).flatMap((ticket) => {
    if (kindOf(ticket.kind) !== "code" || ticket.subtype) return []
    const subtype = subtypeFromPrefix(ticket.title)
    if (!subtype) return []
    if (write) desk.ledger.change(ticket.id, { subtype })
    return [{ ticket, subtype }]
  })
}
