/**
 * A pull request reviewed on GitHub, taken as work — `reviews.py`.
 *
 * Two things wake a ticket in review, and nothing else: a review that **requests changes**,
 * and a comment that **opens on the mention** (`runner.pr_review_mention`). Never a bot's,
 * and never the runner's own, told by the hidden marker it opens on and not by its author: it
 * writes under the account of whoever installed it.
 *
 * What has been read is a mark, the last review and the last line comment seen. The first
 * reading only sets it: what was written before the runner looked is no request to answer
 * weeks later. The threads are kept in `ponos.db` for the session's prompt, a ticket's
 * discussion being too short for a diff.
 *
 * The session answers each thread by a `REPLY <id>: …` line, posted once the work is
 * delivered. One it left out gets a line of the runner's own, so that nobody waits.
 */

import { lines, STATUS, trim, trimStart, WORD } from "@ponos/core"
import { getTicket, keepReview, type ReviewRow, reviewRow, StoreError, type TicketRecord } from "@ponos/db"

import type { Desk } from "./desk.ts"
import { fields, type GitHub, rows, text } from "./github/github.ts"
import { pullRequestState } from "./github/pull-requests.ts"

/** Between two readings of one pull request: a reviewer is not waiting on the second. */
const INTERVAL_SECONDS = 60
const PAGE = 100
const PAGES = 5
export const MOST_THREADS = 20
const HUNK_LINES = 6
const HUNK_CHARACTERS = 700
const BODY_CHARACTERS = 1500

/** What a comment of the runner's starts with, invisible on GitHub. */
export const MARKER = "<!-- ponos -->"

const ADDRESS = /github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)/
const REPLY = new RegExp(String.raw`^[^${WORD}]*REPLY\s+#?([\w\-]+)\s*[:：\-—]+\s*(.+?)\s*$`, "iu")

type Item = Record<string, unknown>

/** What somebody asked for on a pull request, as `ponos.db` keeps it. */
export interface Thread {
  /** What the session answers by. */
  id: string
  /** The comment a reply goes under; 0 for the body of a review, answered at the foot. */
  root: number
  path: string
  line: number
  author: string
  body: string
  /** The end of the diff it is about. */
  hunk: string
  state: string
}

const number = (value: unknown): number => Number(value ?? 0) || 0

function threadOf(kept: unknown): Thread {
  const { id, root, path, line, author, body, hunk, state } = fields(kept)
  return {
    id: text(id),
    root: number(root),
    path: text(path),
    line: number(line),
    author: text(author),
    body: text(body),
    hunk: text(hunk),
    state: text(state),
  }
}

/** The repository and the number of a pull request's address, or null. */
export function pullRequestAt(url: string): { repository: string; number: number } | null {
  const [, repository, found] = ADDRESS.exec(url) ?? []
  return repository && found ? { repository, number: Number(found) } : null
}

const loginOf = (item: Item): string => text(fields(item["user"])["login"])

/** Written by a person: not a bot, not the runner. */
export function isHuman(item: Item): boolean {
  if (text(fields(item["user"])["type"]).toLowerCase() === "bot" || loginOf(item).endsWith("[bot]")) return false
  return !text(item["body"]).includes(MARKER)
}

/** Whether a text opens on the mention: `@ponos fix this`, not `@ponos-ci` nor `ask @ponos`. */
export function mentions(body: unknown, mention: string): boolean {
  const said = trimStart(text(body)).toLowerCase()
  const word = trim(mention).toLowerCase()
  return word !== "" && said.startsWith(word) && !/^[\p{L}\p{N}_-]/u.test(said.slice(word.length))
}

/** Every page of a list of GitHub's; null when it could not be asked. */
async function readAll(github: GitHub, url: string, path: string): Promise<Item[] | null> {
  const found: Item[] = []
  for (let page = 1; page <= PAGES; page += 1) {
    const listed = await github.json(url, ["api", `${path}?per_page=${PAGE}&page=${page}`])
    if (!Array.isArray(listed)) return null
    found.push(...rows(listed))
    if (listed.length < PAGE) break
  }
  return found
}

interface Written {
  reviews: Item[]
  /** The comments on a line of the diff. */
  comments: Item[]
}

/** What was written on that pull request; null when GitHub could not be asked. */
export async function written(github: GitHub, url: string): Promise<Written | null> {
  const where = pullRequestAt(url)
  if (!where) return null
  const base = `repos/${where.repository}/pulls/${where.number}`
  const reviews = await readAll(github, url, `${base}/reviews`)
  const comments = reviews && (await readAll(github, url, `${base}/comments`))
  return reviews && comments ? { reviews, comments } : null
}

/** What was last read of a pull request. */
export type Marks = Pick<ReviewRow, "review_id" | "comment_id">

/** The threads a ticket owes work to since the marks, line comments first, oldest first. */
export function collect(
  { reviews, comments }: Written,
  { since, mention, known = [] }: { since: Marks; mention: string; known?: readonly string[] },
): Thread[] {
  const wanted = new Map<number, Thread>()
  const ofReviews: Thread[] = []
  const requesting = new Set<number>()
  for (const review of reviews) {
    const id = number(review["id"])
    if (id <= since.review_id || !isHuman(review)) continue
    const requests = text(review["state"]).toUpperCase() === "CHANGES_REQUESTED"
    if (requests) requesting.add(id)
    const body = trim(text(review["body"]))
    if (!body || !(requests || mentions(body, mention))) continue
    ofReviews.push({
      id: `review-${id}`,
      root: 0,
      path: "",
      line: 0,
      author: loginOf(review),
      body: body.slice(0, BODY_CHARACTERS),
      hunk: "",
      state: requests ? "changes requested" : "mention",
    })
  }
  for (const comment of comments) {
    const id = number(comment["id"])
    if (!isHuman(comment)) continue
    const requested = requesting.has(number(comment["pull_request_review_id"]))
    if (!requested && !(id > since.comment_id && mentions(comment["body"], mention))) continue
    wanted.set(id, {
      id: String(id),
      root: number(comment["in_reply_to_id"]) || id,
      path: text(comment["path"]),
      line: number(comment["line"]) || number(comment["original_line"]),
      author: loginOf(comment),
      body: trim(text(comment["body"])).slice(0, BODY_CHARACTERS),
      // Its last lines: the comment is about where the hunk ends.
      hunk: lines(text(comment["diff_hunk"])).slice(-HUNK_LINES).join("\n").slice(-HUNK_CHARACTERS),
      state: requested ? "changes requested" : "mention",
    })
  }
  // GitHub numbers what is written in the order it was.
  const onLines = [...wanted].toSorted(([one], [other]) => one - other).map(([, thread]) => thread)
  const onReviews = ofReviews.toSorted((one, other) => number(one.id.slice(7)) - number(other.id.slice(7)))
  return [...onLines, ...onReviews].filter(({ id }) => !known.includes(id))
}

/** The threads as a session reads them. */
export function describeThreads(threads: readonly Thread[]): string {
  const parts = threads.slice(0, MOST_THREADS).map(({ id, author, path, line, hunk, body }) => {
    const place = path ? `${path}:${line}` : "(the review)"
    return [`[${id}] @${author} — ${place}`, ...(hunk ? [`\`\`\`diff\n${hunk}\n\`\`\``] : []), body].join("\n")
  })
  const more = threads.length - parts.length
  return [...parts, ...(more > 0 ? [`(and ${more} more on the pull request)`] : [])].join("\n\n")
}

/** The `REPLY <id>: …` lines of a session's report, by id. */
export function replies(answer: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const line of lines(answer)) {
    const [, id, said] = REPLY.exec(line.replaceAll("`", "")) ?? []
    if (id && said) found.set(id, said)
  }
  return found
}

/** Write in a thread of the pull request; why it could not, or "". */
async function post(github: GitHub, url: string, thread: Thread, said: string): Promise<string> {
  const where = pullRequestAt(url)
  if (!where) return `${url} is no pull request`
  const body = `${MARKER}\n${said}`
  const place = `repos/${where.repository}/pulls/${where.number}/comments/${thread.root}/replies`
  const args = thread.root
    ? ["api", "-X", "POST", place, "-f", `body=${body}`]
    : ["pr", "comment", url, "--body", body]
  const done = await github.gh(url, args)
  return done.ok ? "" : done.err || done.out || "gh failed"
}

// -- the round -------------------------------------------------------------------

const highest = (items: readonly Item[], from = 0): number =>
  items.reduce((most, item) => Math.max(most, number(item["id"])), from)

/** Hand back the tickets in review whose pull request was reviewed; how many went to ready. */
export async function followReviews(desk: Desk, tickets: readonly TicketRecord[]): Promise<number> {
  if (desk.dryRun || !desk.config.runner.pr_review_comments) return 0
  let handed = 0
  for (const ticket of tickets) if (await followOne(desk, ticket)) handed += 1
  return handed
}

async function followOne(desk: Desk, ticket: TicketRecord): Promise<boolean> {
  const { board, github } = desk
  const url = ticket.pull_request
  if (!url.startsWith("http") || desk.claimed.has(ticket.id)) return false
  const asked = Date.now() / 1000
  const last = reviewRow(board, ticket.id)
  const row = last?.url === url ? last : null
  if (row && asked - row.asked < INTERVAL_SECONDS) return false
  const said = await written(github, url)
  if (!said) return false
  const marks: Marks = {
    review_id: highest(said.reviews, row?.review_id),
    comment_id: highest(said.comments, row?.comment_id),
  }
  if (!row) {
    keepReview(board, ticket.id, { url, asked, pending: [], brief: "", ...marks })
    return false
  }
  const pending = row.pending.map(threadOf)
  const threads = collect(said, {
    since: row,
    mention: desk.config.runner.pr_review_mention,
    known: pending.map(({ id }) => id),
  })
  const read = { ...row, asked, ...marks }
  if (threads.length === 0 || (await pullRequestState(github, url)) !== "OPEN") {
    keepReview(board, ticket.id, read)
    return false
  }
  // GitHub took its time: a ticket validated, moved or taken on meanwhile is not pulled back,
  // and the marks stay for the next reading.
  if (desk.claimed.has(ticket.id) || getTicket(board, ticket.id)?.status !== ticket.status) return false
  return handBack(desk, ticket, { before: row, read, threads, pending: [...pending, ...threads] })
}

interface Handed {
  before: ReviewRow
  read: ReviewRow
  /** What was just found, and all the ticket owes an answer to. */
  threads: readonly Thread[]
  pending: Thread[]
}

/** Put the ticket back in ready, these threads kept for its next session. */
function handBack(desk: Desk, ticket: TicketRecord, { before, read, threads, pending }: Handed): boolean {
  const url = read.url
  const brief = desk.voice.say("pr-review-brief", { url, threads: describeThreads(pending) })
  const who = [...new Set(threads.map(({ author }) => `@${author}`))].toSorted().join(", ")
  // The brief first: a ticket ready without it would run again with nothing to say.
  keepReview(desk.board, ticket.id, { ...read, pending, brief })
  try {
    desk.comment(ticket, desk.voice.say("pr-review-handback", { n: threads.length, who, url }))
    desk.set(ticket, { status: STATUS.ready })
  } catch (error) {
    keepReview(desk.board, ticket.id, before)
    if (!(error instanceof StoreError)) throw error
    desk.say(`    ! ${ticket.title} was not handed back for its review — ${error.message}`)
    return false
  }
  desk.say(`  ↻ ${ticket.title} — back in ready, ${threads.length} review comment(s) on GitHub`)
  return true
}

/** The review comments a session of that ticket is to address, or "". */
export function reviewBrief({ board }: Pick<Desk, "board">, ticket: Pick<TicketRecord, "id">): string {
  const row = reviewRow(board, ticket.id)
  return row && row.pending.length > 0 ? row.brief : ""
}

/**
 * Answer every thread the ticket owes one to, once; how many were posted. One the session
 * did not answer is told it is done when the branch `changed`, else `why` nothing was. A
 * reply GitHub refused is said and kept for next time: it fails no work already delivered.
 */
export async function answerReviews(
  desk: Desk,
  ticket: TicketRecord,
  { answer, changed, why = "" }: { answer: string; changed: boolean; why?: string },
): Promise<number> {
  const row = reviewRow(desk.board, ticket.id)
  if (!row || row.pending.length === 0 || desk.dryRun) return 0
  const said = replies(answer)
  const otherwise = changed
    ? desk.voice.say("pr-review-reply-done")
    : desk.voice.say("pr-review-reply-none", { why: why || "-" })
  const posted = new Set<string>()
  for (const thread of row.pending.map(threadOf)) {
    const failure = await post(desk.github, row.url, thread, said.get(thread.id) ?? otherwise)
    if (failure) desk.say(`    ! ${ticket.title} — reply to ${thread.id} not posted: ${failure}`)
    else posted.add(thread.id)
  }
  const now = reviewRow(desk.board, ticket.id) ?? row
  const left = now.pending.filter((kept) => !posted.has(threadOf(kept).id))
  keepReview(desk.board, ticket.id, { ...now, pending: left, brief: left.length > 0 ? now.brief : "" })
  if (posted.size > 0) desk.say(`    · ${posted.size} reply(ies) posted on the pull request`)
  return posted.size
}
