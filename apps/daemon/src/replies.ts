/**
 * Answering the comments that wait for an answer, in the thread they were written in — `replies.py`.
 *
 * Nothing is claimed, no status moves, no worktree is made, and everything here gives way to
 * the work: a ticket about to be run is left alone, since the comment is already going into its
 * prompt. No failure of an answer ever reaches a ticket.
 *
 * **A session per thread, resumed.** It is kept on the runner's own answer, so that a follow-up
 * lands in the conversation that has the frame already. One Claude Code no longer has starts
 * afresh: the history of the thread is on the board.
 *
 * **A ticket is answered so many times a day, and no more** (`reply_max_per_day`): two bots
 * would otherwise keep each other company all night. The stop is written before it is said, and
 * somebody lifts it by a word in the ticket's comments.
 */

import {
  asComment,
  asksToResume,
  awaitingReply,
  commentNumber,
  firstLine,
  flat,
  head,
  isOurs,
  knownEffort,
  runnerNames,
  sessionModel,
  shortId,
  type Thread,
  titleOf,
  transcript,
  withoutMention,
} from "@ponos/core"
import { type Comment, type HistoryEntry, logFile, recordOutcome, Replies, RUNNER_NAME, stateDir, type TicketRecord } from "@ponos/db"

import { type About, aboutTicket, type AsideDesk, isMishap, ticketNow } from "./aside.ts"
import { CONVERSATION } from "./prompts/frames.ts"
import { followUp, messageIn } from "./prompts/ticket.ts"
import { providerEnvironment } from "./provider.ts"
import { comment, commentsOf } from "./reports/comments.ts"
import { holdCredits, outOfCredit } from "./reports/credits.ts"
import { tell } from "./reports/tell.ts"
import { newSession } from "./session/launch.ts"
import type { Outcome } from "./session/outcome.ts"
import { paid } from "./session/paid.ts"

/** The most answers written in one go: the others wait for the next. */
const MOST_ANSWERS = 5
const NAMES = runnerNames("", RUNNER_NAME)
const READS =
  "read as much of it as you need. You are not changing it, and the permissions you are running under will not let you."

/** Answer what waits for it, one thread a ticket, one after the other; each written into the history. */
export async function converse(desk: AsideDesk): Promise<HistoryEntry[]> {
  // Without credit a thread is left unanswered, rather than answered badly.
  if (desk.dryRun || !desk.config.runner.reply || (await desk.underReserve())) return []
  const replies = new Replies(desk.board)
  const pending = waitingThreads(desk, replies)
  if (pending.length === 0) return []
  desk.say(`  ✎ ${pending.length} comment(s) waiting for an answer`)
  const answered: HistoryEntry[] = []
  for (const { ticket, thread } of pending) {
    try {
      const entry = await answer(desk, replies, ticketNow(desk, ticket), thread)
      if (!entry) continue
      recordOutcome(desk.board, entry)
      answered.push(entry)
    } catch (error) {
      if (!isMishap(error)) throw error
      desk.say(`    ! comment not answered: ${firstLine(error)}`)
    }
  }
  return answered
}

interface Pending {
  ticket: string
  thread: Thread<Comment>
}

/** The threads to answer now, the tickets most recently commented on first. */
function waitingThreads(desk: AsideDesk, replies: Replies): Pending[] {
  const pending: Pending[] = []
  for (const ticket of replies.recent()) {
    if (pending.length === MOST_ANSWERS) break
    if (desk.claimed.has(ticket)) continue
    try {
      const comments = desk.ledger.comments(ticket)
      const stopped = replies.stoppedAfter(ticket)
      if (stopped === null) {
        const [thread] = awaitingReply(comments, { me: RUNNER_NAME, names: NAMES })
        if (thread) pending.push({ ticket, thread })
      } else liftIfAsked(desk, replies, ticket, comments, stopped)
    } catch (error) {
      // Deleted since, or a stop that cannot be read: that ticket waits, rather than being
      // answered past its cap.
      if (!isMishap(error)) throw error
    }
  }
  return pending
}

/** Take the stop off a ticket somebody asked to carry on with: said where it was asked, and without a session. */
function liftIfAsked(desk: AsideDesk, replies: Replies, id: string, comments: readonly Comment[], stopped: number): void {
  const word = comments.find(
    (one) => commentNumber(one) > stopped && !isOurs(one, RUNNER_NAME) && asksToResume(one.text, NAMES),
  )
  if (!word) return
  const ticket = ticketNow(desk, id)
  replies.lift(id)
  desk.say(`  ▶ ${titleOf(ticket)} — answering again, as asked`)
  comment(desk, ticket, desk.voice.say("reply-resumed"), word.discussion || word.id)
}

/**
 * The cap is reached: written down first, then said once, on the ticket and to you. In a thread
 * of its own, so that the question left unanswered still waits when the stop is lifted.
 */
function stopReplies(desk: AsideDesk, replies: Replies, ticket: TicketRecord, count: number): void {
  replies.stop(ticket.id, Math.max(0, ...commentsOf(desk, ticket.id).map(commentNumber)))
  desk.say(`    ✋ ${count} answers in 24 h — no more on this ticket until it is lifted`)
  const body = desk.voice.say("reply-cap", { count })
  comment(desk, ticket, body)
  tell(desk, ticket, { event: "blocked", verdict: "blocked", body })
}

async function answer(
  desk: AsideDesk,
  replies: Replies,
  ticket: TicketRecord,
  thread: Thread<Comment>,
): Promise<HistoryEntry | null> {
  const { config, say, voice } = desk
  const cap = config.runner.reply_max_per_day
  const count = cap ? replies.answeredLately(ticket.id) : 0
  if (cap && count >= cap) {
    stopReplies(desk, replies, ticket, count)
    return null
  }
  const message = withoutMention(thread.last.text, NAMES)
  say(`  ✎ ${titleOf(ticket)} — ${head(flat(message), 70)}`)
  const about = await aboutTicket(desk, ticket, {
    template: CONVERSATION,
    message: () => message,
    thread: transcript(thread, RUNNER_NAME),
    reads: () => READS,
    inside: true,
  })
  // A comment that names no discussion opens one, under its own id: answered anywhere else,
  // the question would stay the last word of its thread, and be answered again for ever.
  const discussion = thread.discussion
  const resumed = replies.sessionOf(ticket.id, discussion)
  let outcome = await turn(desk, ticket, about, resumed)
  if (!outcome.ok && resumed && !outcome.exhausted) {
    say("    ↻ that conversation could not be resumed — starting a new one")
    replies.forget(ticket.id, discussion)
    outcome = await turn(desk, ticket, about)
  }
  if (outOfCredit(desk, outcome)) {
    say("    ⏸ out of credit — this one is answered later")
    return null
  }
  // Before anything is written: a comment the board refuses leaves the question waiting, and
  // its session was paid all the same.
  replies.countAnswer(ticket.id)
  const error = firstLine(outcome.error) || voice.say("said-nothing")
  const said = asComment(outcome.ok ? outcome.answer : "") || voice.say("no-reply", { error, log: outcome.log })
  comment(desk, ticket, said, discussion)
  replies.remember(ticket.id, discussion, outcome.session)
  const cost = outcome.cost ? ` · $${outcome.cost.toFixed(3)}` : ""
  say(`    ↳ answered · ${(outcome.seconds / 60).toFixed(1)} min${cost}`)
  return {
    ticket: titleOf(ticket),
    id: ticket.id,
    status: "answered",
    kind: "comment",
    project: about.project.name,
    session: outcome.session,
    seconds: Number(outcome.seconds.toFixed(1)),
    cost_usd: outcome.cost,
  }
}

/**
 * One turn of a conversation, in a mode that cannot write: `reply_permission_mode` is the
 * guardrail, the prompt only explains it. A resumed session has the frame, and is told the
 * message alone.
 */
async function turn(desk: AsideDesk, ticket: TicketRecord, { agent, cwd, prompt }: About, resumed = ""): Promise<Outcome> {
  const { config, voice } = desk
  const model = sessionModel(ticket.model, agent.model, config.runner.model)
  const outcome = await paid(desk, ticket.id, {
    prompt: resumed ? followUp(messageIn(prompt), voice.instruction({ reply: true })) : prompt,
    cwd,
    log: logFile(stateDir(), `${shortId(ticket.id)}-talk`),
    model,
    effort: knownEffort(ticket.effort),
    permissionMode: config.runner.reply_permission_mode,
    timeoutMinutes: config.runner.reply_timeout_minutes,
    session: resumed || newSession(),
    resume: resumed !== "",
    environment: providerEnvironment(config, model),
  })
  holdCredits(desk, outcome)
  return outcome
}
