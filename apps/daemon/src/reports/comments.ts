/** What is said under a ticket, and what the next session is told of it — `reports.py`. */

import {
  askedIn,
  flat,
  isOurs,
  isReport,
  length,
  lines,
  type Question,
  questionTold,
  readReply,
  relayedWords,
  replyTold,
  waitingOn,
} from "@ponos/core"
import { type Comment, RUNNER_NAME, type TicketRecord } from "@ponos/db"

import { isRefusal, type ReportsDesk } from "./desk.ts"

/** How much of a ticket's own history is worth carrying into a prompt. */
const MOST_COMMENTS = 10
const MOST_CHARACTERS = 2000

/** Say something on a ticket. A board that refuses it costs the ticket nothing. */
export function comment({ dryRun, ledger, say }: ReportsDesk, ticket: TicketRecord, text: string, discussion = ""): void {
  if (dryRun) return
  try {
    ledger.comment(ticket.id, text, discussion)
  } catch (error) {
    if (!isRefusal(error)) throw error
    say(`    ! the board refused the comment: ${error.message}`)
  }
}

/** The comments of a ticket, none when they cannot be read. */
export function commentsOf(
  { ledger }: Pick<ReportsDesk, "ledger">,
  id: string,
  refused: (error: Error) => void = () => {},
): Comment[] {
  try {
    return ledger.comments(id)
  } catch (error) {
    if (!isRefusal(error)) throw error
    refused(error)
    return []
  }
}

/** The question a ticket is waiting on, read off its last report. */
export function askedOn(desk: Pick<ReportsDesk, "ledger">, id: string): Question | null {
  return waitingOn(commentsOf(desk, id).map(({ text }) => text))
}

/**
 * What was said on the ticket, ready for the prompt, newest last. Bounded twice, or a ticket
 * that has been round three times would spend the prompt on its own history.
 */
export function discussionOf(desk: Pick<ReportsDesk, "ledger" | "say">, ticket: TicketRecord): string[] {
  const comments = commentsOf(desk, ticket.id, ({ message }) => desk.say(`    ! comments not readable: ${message}`))
  const told: string[] = []
  // The question each comment was written under, so that a “2” reaches the next session as
  // the option it names.
  let asked: Question | null = null
  for (const one of comments.slice(-MOST_COMMENTS)) {
    told.push(lineOf(one, asked))
    if (isReport(one.text)) asked = askedIn(one.text)
  }
  let left = MOST_CHARACTERS
  const kept: string[] = []
  for (const line of told.toReversed()) {
    left -= length(line)
    if (left < 0) break
    kept.unshift(line)
  }
  return kept
}

function lineOf(one: Comment, asked: Question | null): string {
  if (isReport(one.text)) return `a previous run: ${reportTold(one.text)}`
  // Said in a thread rather than reported: as the author's, the next run would read its own
  // words back as an instruction.
  if (isOurs(one, RUNNER_NAME)) return `answered in the comments, by us: ${flat(one.text)}`
  const meant = replyTold(readReply(relayedWords(one.text), asked))
  return `the ticket's author: ${flat(one.text)}${meant ? ` (read as: ${meant})` : ""}`
}

/** A report as the next session reads it: its verdict and its sentence, or its question whole. */
export function reportTold(text: string): string {
  const asked = askedIn(text)
  if (!asked) return flat(lines(text).slice(0, 2).join("\n"))
  const told = lines(text.split("\n\n", 1)[0] ?? "").slice(0, asked.mode === "choice" ? -2 : -1)
  return `${flat(told.join(" "))} — asked: ${questionTold(asked)}`
}
