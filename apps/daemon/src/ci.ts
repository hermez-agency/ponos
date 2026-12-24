/**
 * The checks of a pull request in review, kept beside the ticket that waits on it — `ci.py`.
 *
 * Asked of GitHub a pass at a time and written in `ponos.db`: opening the board asks GitHub
 * nothing. A pull request without a single check has no state at all, which is not a green.
 *
 * Reading the CI is also acting on it, within limits: a ticket whose checks have settled red,
 * or whose pull request no longer merges, goes back to ready with what to do, at most
 * `review.ci_retries` times, and is then blocked with a question. What is not the code's red
 * is left alone: a billing refusal, a base that is red itself, a verdict not yet in.
 */

import { CI_LABELS, Question } from "@ponos/core"
import {
  ciRows,
  type CiRow,
  dropCi,
  keepCi,
  keepRework,
  reworkCounts,
  StoreError,
  type TicketRecord,
} from "@ponos/db"

import type { Desk } from "./desk.ts"
import { type Check, checksOf, failingChecks, failingOn, isRed, PATIENCE, unstartedChecks } from "./github/checks.ts"
import { mergeBlocker, pullRequestBranches, pullRequestHead, pullRequestState } from "./github/pull-requests.ts"

export type CiState = keyof typeof CI_LABELS

/** In seconds: often while something runs, rarely once it settled, only to catch a push. */
export const RUNNING_SECONDS = 30
export const SETTLED_SECONDS = 300

/** What GitHub writes on a job it never started for the account's billing. */
const BILLING = ["recent account payments have failed", "spending limit needs to be increased"]

const isRunning = ({ bucket }: Pick<Check, "bucket">): boolean => bucket === "pending" || bucket === ""

/** "" for no check. A red one wins over a running one: the verdict is already known. */
export function ciState(checks: readonly Pick<Check, "bucket">[]): CiState | "" {
  if (checks.length === 0) return ""
  if (checks.some(isRed)) return "failed"
  return checks.some(isRunning) ? "pending" : "passed"
}

/** Is that annotation GitHub refusing a job for the account's billing? */
export function isBilling(reason: string): boolean {
  const said = reason.toLowerCase()
  return BILLING.some((fragment) => said.includes(fragment))
}

export interface CiCard {
  state: CiState
  label: string
  checks: unknown[]
  link: string
  /** How many times the CI was handed back to a session, out of `limit`. */
  retries: number
  limit: number
}

/** What a card shows of a stored row; null when there is nothing worth drawing. */
export function ciCard(row: CiRow | null | undefined, url: string, { retries = 0, limit = 0 } = {}): CiCard | null {
  const state = row?.state
  if (!row || row.url !== url || (state !== "pending" && state !== "passed" && state !== "failed")) return null
  const link = `${url.replace(/\/+$/, "")}/checks`
  return { state, label: CI_LABELS[state], checks: row.checks, link, retries, limit }
}

/** What was just read of a pull request: the commit it is at, and its checks. */
export interface Reading {
  url: string
  head: string
  checks: readonly Check[]
}

/**
 * The row after that reading. Another head is a push: running again at once, and for as long
 * as GitHub takes to register the new commit's checks.
 */
export function settled(row: CiRow | null | undefined, { url, head, checks }: Reading, now: number): CiRow {
  const known = row?.url === url ? row : null
  const pushed = known !== null && known.head !== "" && known.head !== head
  const since = pushed || !known ? now : known.since
  const awaited = checks.length === 0 && Boolean(known?.state) && (pushed || now - since < PATIENCE.appear)
  return { url, head, state: awaited ? "pending" : ciState(checks), checks: [...checks], since, asked: now }
}

/** Is it time to ask GitHub again about that pull request? */
export function isDue(row: Pick<CiRow, "url" | "state" | "asked"> | null | undefined, url: string, now: number): boolean {
  if (!row || row.url !== url) return true
  return now - row.asked >= (row.state === "" || row.state === "pending" ? RUNNING_SECONDS : SETTLED_SECONDS)
}

/** Read the checks of the tickets in review, and of no other. How many cards changed state. */
export async function followCi(desk: Desk, reviewed: readonly TicketRecord[]): Promise<number> {
  const { board, github } = desk
  const rows = ciRows(board)
  const following = new Set<string>()
  let changed = 0
  for (const ticket of reviewed) {
    const url = ticket.pull_request
    if (!url.startsWith("http")) continue
    following.add(ticket.id)
    const now = Date.now() / 1000
    const before = rows.get(ticket.id)
    if (!isDue(before, url, now)) continue
    const head = await pullRequestHead(github, url)
    if (!head) continue
    const checks = await checksOf(github, url)
    const row = settled(before, { url, head, checks }, now)
    keepCi(board, ticket.id, row)
    if (!desk.dryRun) await rework(desk, ticket, checks)
    if (row.state !== (before?.state ?? "")) changed += 1
    const label = ciCard(row, url)?.label ?? ""
    if (desk.dryRun || ticket.ci === label) continue
    try {
      desk.set(ticket, { ci: label })
    } catch (error) {
      if (!(error instanceof StoreError)) throw error
      desk.say(`    ! the CI of ${ticket.title} was not written — ${error.message}`)
    }
  }
  dropCi(
    board,
    [...rows.keys()].filter((id) => !following.has(id)),
  )
  return changed
}

/**
 * Put the ticket back in ready when its pull request is for a session to repair; whether it
 * was. Only on checks that have all stopped, so that a push is never answered by a second
 * rework before its own CI has spoken.
 */
async function rework(desk: Desk, ticket: TicketRecord, checks: readonly Check[]): Promise<boolean> {
  const { board, github, voice } = desk
  const url = ticket.pull_request
  const limit = desk.config.review.ci_retries
  const { count, baseSaid } = reworkCounts(board).get(ticket.id) ?? { count: 0, baseSaid: false }
  const state = ciState(checks)
  const red = state === "failed"
  if (state === "pending" || (red && checks.some(isRunning))) return false
  const unmergeable = (await mergeBlocker(github, url)) !== ""
  if (!red && !unmergeable) {
    if (state === "passed" && (count > 0 || baseSaid)) keepRework(board, ticket.id, { count: 0, baseSaid: false })
    return false
  }
  if (desk.claimed.has(ticket.id)) return false
  const failing = red ? await failingChecks(github, url) : []
  if (red && !unmergeable) {
    if (await unstartedChecks(github, url)) return false
    const base = (await pullRequestBranches(github, url))?.base ?? ""
    const inherited = new Set(await failingOn(github, url, base))
    if (failing.length > 0 && failing.every((name) => inherited.has(name))) {
      if (!baseSaid) {
        desk.say(`  · ${ticket.title} — CI red on ${base} too, no retry`)
        keepRework(board, ticket.id, { count, baseSaid: true })
        desk.comment(ticket, voice.say("ci-base-red", { base, names: failing.join(", ") }))
      }
      return false
    }
  }
  if ((await pullRequestState(github, url)) !== "OPEN") return false
  // Asked again: a session may have taken the ticket while GitHub was answering.
  if (desk.claimed.has(ticket.id)) return false
  try {
    if (count >= limit) {
      exhausted(desk, ticket, count)
      return false
    }
    const why = [red ? voice.say("ci-rework-red") : "", unmergeable ? voice.say("ci-rework-conflict") : ""]
    const names = failing.join(", ") || voice.say("ci-rework-none")
    const said = { n: count + 1, limit, why: why.filter(Boolean).join("; "), url, names }
    desk.comment(ticket, voice.say("ci-rework", said))
    desk.set(ticket, { status: "ready" })
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    desk.say(`    ! ${ticket.title} was not handed back for its CI — ${error.message}`)
    return false
  }
  keepRework(board, ticket.id, { count: count + 1, baseSaid: false })
  desk.say(`  ↻ ${ticket.title} — back in ready for its CI (${count + 1}/${limit})`)
  return true
}

/** Every retry spent: a question, and the counter starts again for whoever answers it. */
function exhausted({ board, config, voice, say, fail }: Desk, ticket: TicketRecord, count: number): void {
  const [url, limit] = [ticket.pull_request, config.review.ci_retries]
  say(`  ✗ ${ticket.title} — CI retries spent (${count}/${limit})`)
  keepRework(board, ticket.id, { count: 0, baseSaid: false })
  const reason = voice.say("ci-rework-exhausted", { limit })
  const ask = voice.say("ci-rework-exhausted-question", { limit, url })
  fail(ticket, {
    code: "ci.rework-exhausted",
    reason,
    detail: url,
    blocked: true,
    question: Question.parse({ ask, why: reason, category: "ci" }),
  })
}
