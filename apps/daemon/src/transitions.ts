/**
 * The « On » prompt of a ticket, run at each change of its status — `transitions.py`.
 *
 * **A change is something seen, not something told.** The board is moved from four places, one
 * of them a browser. So it is read, and compared with the status each ticket was last seen
 * with: the first sight of a ticket is a starting point, and two changes between two readings
 * are one.
 *
 * **One execution per change, written down before it starts** (`observeStatus` of `@ponos/db`).
 * One a dead run left behind is closed and never run again; one that never started for want of
 * credit is still to be run.
 *
 * **Not a loop.** Whatever status changed while an execution ran is adopted without running
 * anything, and a ticket it created is one generation below its own: past `on_max_depth` its
 * changes run nothing. Somebody who moves a ticket in those minutes loses that one change, the
 * price of not asking the session what it touched.
 *
 * It may act, so it has a ceiling (`budget.on_usd`), and what goes wrong is a comment: the
 * status is never touched.
 */

import {
  allowedEffort,
  allowedModel,
  delivers,
  firstLine,
  flat,
  knownEffort,
  publicId,
  shortId,
  titleOf,
  trim,
} from "@ponos/core"
import {
  abandonTransitions,
  adoptStatus,
  endTransition,
  type HistoryEntry,
  listTickets,
  logFile,
  observeStatus,
  pendingTransitions,
  recordOutcome,
  requeueTransition,
  startTransition,
  stateDir,
  type TicketRecord,
  type Transition,
  watchOnly,
} from "@ponos/db"

import { aboutTicket, type AsideDesk, isMishap, ticketNow } from "./aside.ts"
import { beside } from "./execution/given.ts"
import { RULES, writeRules } from "./guards.ts"
import { ON_STATUS } from "./prompts/frames.ts"
import { providerEnvironment } from "./provider.ts"
import { comment } from "./reports/comments.ts"
import { holdCredits, outOfCredit } from "./reports/credits.ts"
import { isRefusal } from "./reports/desk.ts"
import { nowSeconds } from "./reports/time.ts"
import type { Outcome } from "./session/outcome.ts"
import { paid } from "./session/paid.ts"

/** The executions of one reading: the others wait for the next, their change already written down. */
const BATCH = 3
/** Past its own time limit, how long before an execution is held to be a dead run's, in seconds. */
const LEEWAY = 300

/** One for as long as the runner lives: it holds when the board was last read. */
export class Transitions {
  readonly #desk: AsideDesk
  #readAt = 0

  constructor(desk: AsideDesk) {
    this.#desk = desk
  }

  /** See what moved since the last reading, and run the prompts it wakes; each written into the history. */
  async run(): Promise<HistoryEntry[]> {
    const desk = this.#desk
    const { on, on_interval_seconds: interval } = desk.config.runner
    if (desk.dryRun || !on || nowSeconds() - this.#readAt < interval) return []
    this.#readAt = nowSeconds()
    const ran: HistoryEntry[] = []
    try {
      watch(desk)
      for (const change of (await desk.underReserve()) ? [] : pendingTransitions(desk.board, BATCH)) {
        if (await desk.underReserve()) break
        if (!startTransition(desk.board, change.id)) continue
        const entry = await attempt(desk, change)
        if (!entry) continue
        recordOutcome(desk.board, entry)
        ran.push(entry)
      }
    } catch (error) {
      if (!isRefusal(error)) throw error
      desk.say(`  ! « On » not read: ${firstLine(error)}`)
    }
    return ran
  }
}

/** Write down what moved among the tickets that carry a prompt. */
function watch({ board, config, say }: AsideDesk): void {
  const { on_max_depth: deepest, on_timeout_minutes: limit } = config.runner
  abandonTransitions(board, limit * 60 + LEEWAY)
  const carrying = listTickets(board).filter(({ on_change }) => on_change)
  watchOnly(board, new Set(carrying.map(({ id }) => id)))
  for (const ticket of carrying) {
    const change = observeStatus(board, ticket.id, ticket.status, { title: titleOf(ticket), deepest })
    if (change) say(`  ⇄ ${titleOf(ticket)} — ${change.old} → ${change.new}`)
  }
}

/** Run one change's prompt; whatever happens, its row is closed. */
async function attempt(desk: AsideDesk, change: Transition): Promise<HistoryEntry | null> {
  try {
    return await fire(desk, change)
  } catch (error) {
    if (!isMishap(error)) throw error
    endTransition(desk.board, change.id, "failed", { result: firstLine(error) })
    complain(desk, change, firstLine(error))
    return null
  }
}

function complain(desk: AsideDesk, { new: next, old, ticket }: Transition, reason: string): void {
  try {
    comment(desk, ticketNow(desk, ticket), desk.voice.say("on-failed", { old, new: next, reason }))
  } catch (error) {
    // The ticket is gone: there is nobody left to tell.
    if (!isMishap(error)) throw error
  }
}

async function fire(desk: AsideDesk, change: Transition): Promise<HistoryEntry | null> {
  const { board, config, say } = desk
  const ticket = ticketNow(desk, change.ticket)
  const prompt = ticket.on_change
  if (!prompt) {
    endTransition(board, change.id, "skipped", { result: "the prompt was emptied before it ran" })
    return null
  }
  const [title, moved] = [titleOf(ticket), `${change.old} → ${change.new}`]
  const before = statusesOf(desk)
  const about = await aboutTicket(desk, ticket, {
    template: ON_STATUS,
    message: (project) => described(desk, ticket, change, project),
    reads: (cwd) => `read it as much as you need, and do not change it. Your working directory is ${cwd}, which belongs to nobody.`,
    inside: false,
  })
  say(`  ⇄ ${title} — « On » : ${moved}`)
  const { runner, budget } = config
  // Not the ticket's own session: never the dearest model, nor the most effort.
  const model = allowedModel(ticket.model || about.agent.model || runner.model)
  const log = logFile(stateDir(), `${shortId(ticket.id)}-on`)
  const outcome = await paid(desk, ticket.id, {
    prompt: about.prompt,
    cwd: about.cwd,
    log,
    guard: guardOf(desk, log, prompt),
    model,
    effort: allowedEffort(knownEffort(ticket.effort)),
    permissionMode: runner.on_permission_mode || runner.permission_mode,
    timeoutMinutes: runner.on_timeout_minutes,
    environment: providerEnvironment(config, model),
    maxBudget: budget.on_usd,
  })
  holdCredits(desk, outcome)
  if (outOfCredit(desk, outcome)) {
    requeueTransition(board, change.id)
    say("    ⏸ out of credit — this one is run later")
    return null
  }
  settle(desk, before, change)
  const project = about.project.name
  const reason = whyFailed(desk, outcome)
  const { cost: cost_usd, seconds, session } = outcome
  const state = reason ? "failed" : "ok"
  endTransition(board, change.id, state, { result: reason || flat(outcome.summary || outcome.answer), cost_usd, seconds, session, project })
  if (reason) complain(desk, change, `${reason} (${outcome.log})`)
  say(reason ? `    ! failed — ${reason}` : `    ↳ done · ${(seconds / 60).toFixed(1)} min · $${cost_usd.toFixed(3)}`)
  return {
    ticket: title,
    id: ticket.id,
    status: `on-${state}`,
    kind: "on",
    project,
    transition: moved,
    session,
    seconds: Number(seconds.toFixed(1)),
    cost_usd,
  }
}

function whyFailed({ config, voice }: AsideDesk, outcome: Outcome): string {
  if (outcome.overBudget) return voice.say("on-over-budget", { limit: config.budget.on_usd })
  if (outcome.ok && !outcome.blocked) return ""
  return firstLine(outcome.error) || firstLine(outcome.summary) || voice.say("on-nothing")
}

/**
 * No push and no pull request, whatever the ticket's type: work that belongs in the repository
 * is a ticket, and this runs at every change. The line `deliver: pull_request` of the prompt
 * itself allows it.
 */
function guardOf({ say }: AsideDesk, log: string, prompt: string): string {
  if (delivers("publication", prompt)) return ""
  const path = beside(log, ".guards.json")
  try {
    writeRules(path, { ...RULES, deliver: false })
    return path
  } catch (error) {
    if (!isMishap(error)) throw error
    say(`    ! the guards of this prompt could not be written: ${error.message}`)
    return ""
  }
}

/** What the session is shown of the change: the facts, then the prompt. */
function described({ ledger }: AsideDesk, ticket: TicketRecord, { depth, new: next, old }: Transition, project: string): string {
  const { cost, duration, pull_request } = ticket
  const [url, id] = [ledger.page(ticket.id).url, publicId(ticket)]
  const facts = [
    `- Old status: ${old}`,
    `- New status: ${next}`,
    `- Ticket: ${titleOf(ticket)} (${url})`,
    ...(id ? [`- Public id: ${id}`] : []),
    `- Project: ${project || "(none)"}`,
    ...(pull_request ? [`- Pull request: ${pull_request}`] : []),
    ...(cost ? [`- Cost ($): ${cost}`] : []),
    ...(duration ? [`- Duration (min): ${duration}`] : []),
    ...(depth
      ? [`- Generation: this ticket was created by an execution of this kind, ${depth} generation(s) down`]
      : []),
    "- The result is in the discussion above: the last report is the run's own.",
  ]
  return `${facts.join("\n")}\n\n## The prompt of the ticket\n\n${trim(ticket.on_change)}`
}

const statusesOf = ({ board }: AsideDesk): Map<string, string> =>
  new Map(listTickets(board).map(({ id, status }) => [id, status]))

/** Adopt whatever the execution changed, so that none of it runs a prompt. */
function settle(desk: AsideDesk, before: ReadonlyMap<string, string>, { depth }: Transition): void {
  for (const [ticket, status] of statusesOf(desk)) {
    const was = before.get(ticket)
    if (was === undefined) adoptStatus(desk.board, ticket, status, depth + 1)
    else if (was !== status) adoptStatus(desk.board, ticket, status)
  }
}
