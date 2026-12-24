/**
 * Reading the blocked column again, for what the ticket was waiting on and that came about
 * without anybody saying so — `unblocking.py`.
 *
 * Opt-in (`runner.unblock`): it spends a session per ticket. A short one, that changes nothing,
 * is shown the ticket and the whole board, and decides `unblock` or `keep`, with a reason. A
 * decision nobody can read is not an unblocking: the ticket stays where it is.
 *
 * **Each ticket has its own clock**, `unblock_interval_seconds`, held before its session starts:
 * one that crashes is not asked again at once. A ticket that has just stopped is left to the
 * person who is reading its question.
 */

import { firstLine, flat, knownEffort, publicId, sessionModel, shortId, STATUS, titleOf, trim } from "@ponos/core"
import { type HistoryEntry, listTickets, logFile, recordOutcome, stateDir, type TicketRecord } from "@ponos/db"

import { aboutTicket, type AsideDesk, isMishap } from "./aside.ts"
import type { BoardDesk } from "./board/desk.ts"
import { isAnswered } from "./board/queue.ts"
import { UNBLOCK } from "./prompts/frames.ts"
import { providerEnvironment } from "./provider.ts"
import { comment, commentsOf } from "./reports/comments.ts"
import { holdCredits, outOfCredit } from "./reports/credits.ts"
import { isRefusal, type Wait } from "./reports/desk.ts"
import { nowSeconds } from "./reports/time.ts"
import { paid } from "./session/paid.ts"

/** Between two readings of the column, in seconds. */
const PASS = 300
/** A ticket edited more recently than this just stopped. */
const GRACE = 3600
/** The sessions one reading may start. */
const BATCH = 3
/** How much of the board the session is shown, to find a dependency in. */
const OVERVIEW = 200

const DECISION = /^\W*DECISION\s*:\s*(unblock|keep)\b/gim
const REASON = /^\W*REASON\s*:\s*(.+(?:\n(?!\W*DECISION\b).+)*)/gim

export type UnblockDesk = AsideDesk & Pick<BoardDesk, "agentLabel">

/**
 * What the session decided and why; null when it did not say. The last line wins, a session
 * thinking aloud before it concludes, and nobody unblocks without a reason.
 */
export function readDecision(answer: string): { decision: "unblock" | "keep"; reason: string } | null {
  const decided = [...answer.matchAll(DECISION)].at(-1)?.[1]?.toLowerCase()
  const reason = flat([...answer.matchAll(REASON)].at(-1)?.[1] ?? "")
  if (!reason || (decided !== "unblock" && decided !== "keep")) return null
  return { decision: decided, reason }
}

const clockOf = ({ id }: TicketRecord): Wait => `unblock:${id}`

/** Examine a few blocked tickets, and put back those that can go; each written into the history. */
export async function unblock(desk: UnblockDesk): Promise<HistoryEntry[]> {
  const { board, config, dryRun, say, waits } = desk
  if (dryRun || !config.runner.unblock || (await desk.underReserve()) || waits.held("unblock")) return []
  waits.hold("unblock", nowSeconds() + PASS)
  const examined: HistoryEntry[] = []
  try {
    const due = listTickets(board, { status: STATUS.blocked }).filter((ticket) => isWorthALook(desk, ticket))
    if (due.length === 0) return []
    const overview = overviewOf(listTickets(board))
    for (const ticket of due.slice(0, BATCH)) {
      if (await desk.underReserve()) break
      waits.hold(clockOf(ticket), nowSeconds() + config.runner.unblock_interval_seconds)
      try {
        const entry = await examine(desk, ticket, overview)
        if (!entry) continue
        recordOutcome(board, entry)
        examined.push(entry)
      } catch (error) {
        if (!isMishap(error)) throw error
        say(`    ! ${titleOf(ticket)} not examined: ${firstLine(error)}`)
      }
    }
  } catch (error) {
    if (!isRefusal(error)) throw error
    say(`  ! blocked tickets not examined: ${firstLine(error)}`)
  }
  return examined
}

/** Nobody has it in hand, it has not just stopped, and it was not seen lately. */
function isWorthALook(desk: UnblockDesk, ticket: TicketRecord): boolean {
  if (desk.claimed.has(ticket.id) || ticket.waiting || desk.waits.held(clockOf(ticket))) return false
  // An unreadable date hides no ticket.
  if (Date.now() - Date.parse(ticket.edited_at) < GRACE * 1000) return false
  // An answer under its question already puts it back in the queue.
  return !isAnswered(desk, ticket)
}

/** Every ticket of the board, a line each: the dependencies are in there. */
function overviewOf(tickets: readonly TicketRecord[]): string {
  const listed = tickets.slice(0, OVERVIEW).map((ticket) => {
    return `- [${ticket.status || "?"}] ${titleOf(ticket)} (${publicId(ticket) || shortId(ticket.id)})`
  })
  const more = tickets.length - OVERVIEW
  return listed.join("\n") + (more > 0 ? `\n(and ${more} more)` : "")
}

async function examine(desk: UnblockDesk, ticket: TicketRecord, overview: string): Promise<HistoryEntry | null> {
  const { config, say, voice, waits } = desk
  const { agent, cwd, project, prompt } = await aboutTicket(desk, ticket, {
    template: UNBLOCK,
    message: () => overview,
    reads: () =>
      "read it if the blockage depends on it. You are not changing it, and the permissions you are running under will not let you.",
    inside: true,
  })
  say(`  🔓 ${titleOf(ticket)} — is it still blocked?`)
  const outcome = await paid(desk, ticket.id, {
    prompt,
    cwd,
    log: logFile(stateDir(), `${shortId(ticket.id)}-unblock`),
    model: sessionModel(ticket.model, agent.model, config.runner.model),
    effort: knownEffort(ticket.effort),
    permissionMode: config.runner.reply_permission_mode,
    timeoutMinutes: config.runner.reply_timeout_minutes,
    environment: providerEnvironment(config),
  })
  holdCredits(desk, outcome)
  if (outOfCredit(desk, outcome)) {
    waits.release(clockOf(ticket))
    say("    ⏸ out of credit — this one is looked at later")
    return null
  }
  const said = readDecision(outcome.ok ? outcome.answer : "")
  if (!said) {
    say("    ? no decision — left blocked, nothing written")
    return null
  }
  const { decision, reason } = said
  if (decision === "unblock") {
    desk.set(ticket, { status: STATUS.ready })
    comment(desk, ticket, voice.report(voice.verdict("requeued"), voice.say("unblocked", { reason })))
  } else {
    const note = voice.say("kept-blocked", { reason })
    // Not said twice in a row.
    if (trim(commentsOf(desk, ticket.id).at(-1)?.text ?? "") !== trim(note)) comment(desk, ticket, note)
  }
  say(`    ↳ ${decision === "unblock" ? "unblocked" : "kept blocked"} — ${reason}`)
  return {
    ticket: titleOf(ticket),
    id: ticket.id,
    status: decision === "unblock" ? "unblocked" : "kept-blocked",
    kind: "unblock",
    project: project.name,
    reason,
    session: outcome.session,
    seconds: Number(outcome.seconds.toFixed(1)),
    cost_usd: outcome.cost,
  }
}
