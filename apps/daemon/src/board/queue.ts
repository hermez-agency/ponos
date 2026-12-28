/**
 * What is to be run now, in which order, and why the rest waits — `board.py`.
 *
 * Two ways in: the ready column, and a ticket the runner already reported on that has been
 * answered since. Once a ticket is to be run, what put it there changes nothing.
 */

import { isAddressed, isOurs, isReport, kindOf, runnerNames, STATUS, STATUSES, titleOf } from "@ponos/core"
import {
  getTicket,
  type HeldReason,
  hold,
  type ListedTicket,
  listTickets,
  namedTickets,
  RUNNER_NAME,
  type TicketRecord,
  unmet,
} from "@ponos/db"

import { commentsOf } from "../reports/comments.ts"
import { type BoardDesk, inRepository } from "./desk.ts"
import type { InHand } from "./in-hand.ts"

/**
 * The statuses that already speak for a ticket: a comment there is a conversation about the
 * work, not a request to do it again. What is left is where a run leaves a ticket it could not
 * finish, which is where an answer is expected.
 */
const SETTLED: ReadonlySet<string> = new Set([
  STATUS.done,
  STATUS.review,
  STATUS.validated,
  STATUS.ready,
  STATUS.running,
  STATUS.waiting,
  STATUS.cancelled,
  STATUS.paused,
])

/** All a pass has to read: the ready column, and those an answer may wake. */
const READ = STATUSES.filter((status) => status === STATUS.ready || !SETTLED.has(status))

export interface Dated {
  ticket: ListedTicket
  until: Date
}

/** Why a ready ticket is left there, for what this pass alone knows. */
export type Why = "running" | "places" | "limit" | "project" | "browser"

interface Waiting {
  ticket: ListedTicket
  why: Why
}

/** One for as long as the runner lives: what it last said is what keeps it from repeating itself. */
export class Queue {
  readonly #desk: BoardDesk
  /** The tickets held for one they come after, and the names of those. */
  waitingOn = new Map<string, { ticket: ListedTicket; named: string }>()
  /** Why each ticket the last reading did not take was left there. */
  #holding = new Map<string, Waiting>()
  /** The browser profiles somebody else held when a ticket was passed over for them. */
  readonly #busy = new Map<string, string>()
  /** Null until the first look, so that what a pass that died left is replaced. */
  #explained: Map<string, Why> | null = null

  constructor(desk: BoardDesk) {
    this.#desk = desk
  }

  /**
   * The tickets to run now, and those waiting for their date. A ticket with a date is
   * *scheduled*, not merely deadlined: one without starts within seconds, so a date can only
   * be there to say “not yet”.
   */
  async read(): Promise<{ tickets: ListedTicket[]; dated: Dated[] }> {
    const { board } = this.#desk
    const all = listTickets(board, { status: READ })
    const found = this.#free([...all.filter(({ status }) => status === STATUS.ready), ...this.#woken(all)])
    await this.#sayInterrupted(found)
    const now = new Date()
    const dated: Dated[] = []
    const eligible: { ticket: ListedTicket; moment: number }[] = []
    for (const ticket of found) {
      const moment = await this.#desk.momentOf(ticket)
      if (moment && moment > now) dated.push({ ticket, until: moment })
      else eligible.push({ ticket, moment: moment?.getTime() ?? Infinity })
    }
    return {
      tickets: eligible.toSorted(byRank).map(({ ticket }) => ticket),
      dated: dated.toSorted((one, other) => one.until.getTime() - other.until.getTime()),
    }
  }

  /** Those whose « Après » are all finished; the others are kept, and said when what they wait for changes. */
  #free(tickets: readonly ListedTicket[]): ListedTicket[] {
    const { board, say } = this.#desk
    const waiting: typeof this.waitingOn = new Map()
    const free = tickets.filter((ticket) => {
      const left = unmet(ticket, (id) => getTicket(board, id))
      if (left.length > 0) waiting.set(ticket.id, { ticket, named: namedTickets(left) })
      return left.length === 0
    })
    for (const [id, { ticket, named }] of waiting) {
      if (this.waitingOn.get(id)?.named !== named) say(`  … ${titleOf(ticket)} — waiting for: ${named}`)
    }
    this.waitingOn = waiting
    return free
  }

  /** Said only by a pass that can act on it: a wait lasts hours, and this would be all the journal says. */
  async #sayInterrupted(tickets: readonly ListedTicket[]): Promise<void> {
    const count = tickets.filter(({ waiting }) => waiting).length
    if (count > 0 && !(await this.#desk.underReserve())) {
      this.#desk.say(`  ▶ ${count} ticket(s) waiting for credit — picked up first`)
    }
  }

  #woken(all: readonly ListedTicket[]): ListedTicket[] {
    const woken = all.filter((ticket) => !SETTLED.has(ticket.status) && isAnswered(this.#desk, ticket))
    for (const ticket of woken) this.#desk.say(`  ↻ ${titleOf(ticket)} — answered in a comment, picked up again`)
    return woken
  }

  /** In the column and in a session of this pass at once: run again once that session is over. */
  holdRunning(tickets: readonly ListedTicket[], hand: InHand): void {
    const running = tickets.filter(({ id }) => hand.has(id))
    this.#holding = new Map(running.map((ticket) => [ticket.id, { ticket, why: "running" }]))
  }

  /**
   * Take the first queued ticket whose project has a place left and whose browser profiles are
   * free, and put it in hand; those passed over stay queued. One already in hand is dropped.
   *
   * The queue holds tickets without their texts: the one taken is read again, whole. It keeps the
   * status it was queued with, which is what tells its claim that somebody moved it since.
   */
  async pick(queued: ListedTicket[], hand: InHand): Promise<TicketRecord | null> {
    const limit = Math.max(1, this.#desk.config.runner.max_concurrent_per_project)
    for (const ticket of queued.slice()) {
      const drop = () => void queued.splice(queued.indexOf(ticket), 1)
      if (hand.has(ticket.id)) {
        drop()
        continue
      }
      const project = await inRepository(this.#desk, ticket)
      if (project && hand.holding(project) >= limit) {
        if (!this.#holding.has(ticket.id)) this.#holding.set(ticket.id, { ticket, why: "project" })
        continue
      }
      const whole = getTicket(this.#desk.board, ticket.id)
      if (!whole) {
        drop()
        continue
      }
      const busy = this.#desk.takeProfiles(ticket, kindOf(ticket.kind))
      if (busy.length > 0) {
        this.#holding.set(ticket.id, { ticket, why: "browser" })
        this.#busy.set(ticket.id, busy.join(", "))
        continue
      }
      drop()
      this.#holding.delete(ticket.id)
      this.#busy.delete(ticket.id)
      hand.take(ticket.id, project)
      return { ...whole, status: ticket.status }
    }
    return null
  }

  /**
   * Write down why each ready ticket this pass knows of is still waiting: a column that stays
   * full while nothing says why reads as a broken runner. When it changes, and not at every
   * look. `over` is the pass ending: nothing it held is held any more.
   */
  explain(queued: readonly ListedTicket[], width: number, { limited = false, over = false } = {}): void {
    if (over) this.#holding.clear()
    const reasons = new Map(this.#holding)
    for (const ticket of queued) {
      if (!reasons.has(ticket.id)) reasons.set(ticket.id, { ticket, why: limited ? "limit" : "places" })
    }
    const before = this.#explained
    const same = before?.size === reasons.size && [...reasons].every(([id, { why }]) => before.get(id) === why)
    if (same && !over) return
    const limit = Math.max(1, this.#desk.config.runner.max_concurrent_per_project)
    const details: Partial<Record<Why, string>> = { places: String(width), project: String(limit) }
    const detailOf = (id: string, why: Why) => (why === "browser" ? (this.#busy.get(id) ?? "") : (details[why] ?? ""))
    if (!this.#desk.dryRun) {
      const written = [...reasons].map(([id, { why }]): [string, HeldReason] => [
        id,
        { reason: why, detail: detailOf(id, why) },
      ])
      hold(this.#desk.board, new Map(written))
    }
    for (const [id, { ticket, why }] of reasons) {
      if (before?.get(id) !== why) this.#desk.say(`  … ${titleOf(ticket)} — waiting: ${told(why, detailOf(id, why))}`)
    }
    this.#explained = new Map([...reasons].map(([id, { why }]) => [id, why]))
  }
}

function told(why: Why, detail: string): string {
  switch (why) {
    case "running":
      return "a session is still on it — run again once it ends"
    case "places":
      return `all ${detail} place(s) taken — it starts at the next free one`
    case "limit":
      return "--limit reached for this run"
    case "project":
      return `its project already holds ${detail} place(s) — it starts when one frees`
    case "browser":
      return `its browser profile ${detail} is in use — it starts once it is given back`
  }
}

/**
 * What the credit interrupted first, since it is half done; then the highest priority, the one
 * whose date passed longest ago, and age last, so that newer work starves nothing.
 */
function byRank(one: { ticket: ListedTicket; moment: number }, other: typeof one): number {
  const [a, b] = [one.ticket, other.ticket]
  return (
    Number(b.waiting) - Number(a.waiting) ||
    b.priority - a.priority ||
    (one.moment === other.moment ? 0 : one.moment - other.moment) ||
    (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)
  )
}

/**
 * Did somebody have the last word on a ticket this runner reported on? What the runner said
 * since is no answer, and a comment that *names* it asks it to speak rather than to work. The
 * report the next run posts is what closes the ticket again.
 */
export function isAnswered(desk: Pick<BoardDesk, "agentLabel" | "ledger">, ticket: ListedTicket): boolean {
  if (ticket.agent && ticket.agent !== desk.agentLabel) return false
  const comments = commentsOf(desk, ticket.id)
  const reported = comments.findLastIndex(({ text }) => isReport(text))
  if (reported < 0) return false
  const last = comments.slice(reported + 1).findLast((comment) => !isOurs(comment, RUNNER_NAME))
  return last !== undefined && !isAddressed(last.text, runnerNames("", RUNNER_NAME))
}
