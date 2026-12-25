/**
 * One pass over the board, from its queue to its last session — `runner.py`.
 *
 * What `ponos run` does without a daemon: every place filled, and filled again for as long as
 * a session runs, since the board has moved meanwhile. It takes one ticket asked for by name
 * just as well, and then nothing else.
 */

import { firstLine, STATUS, titleOf } from "@ponos/core"
import { type HistoryEntry, recordOutcome, resolveTicket, StoreError, type TicketRecord } from "@ponos/db"

import { orphans } from "./adoption.ts"
import { answers } from "./answers.ts"
import { InHand } from "./board/in-hand.ts"
import { inRepository } from "./board/desk.ts"
import { Queue } from "./board/queue.ts"
import { closeMerged, releaseWaiting, sweep } from "./board/upkeep.ts"
import type { Errands } from "./delivery/merge.ts"
import { carryOut, readValidated } from "./delivery/validated.ts"
import { sendDigest } from "./digest.ts"
import { execute } from "./execution.ts"
import { prepare } from "./preparation.ts"
import { bornOfSchedules } from "./recurrence.ts"
import { converse } from "./replies.ts"
import { isRefusal } from "./reports/desk.ts"
import type { Runner } from "./runner.ts"
import { isPrepared } from "./scheduler.ts"
import { Transitions } from "./transitions.ts"
import { unblock } from "./unblocking.ts"
import { advanceWorkflows } from "./workflow-runs.ts"

export interface Passing {
  /** How many tickets it starts at most. */
  limit?: number
  /** One ticket, by its id or its public name, and no other. */
  reference?: string
  /** Say that there was nothing to do: to somebody who looks, not to a journal that repeats. */
  announceIdle?: boolean
}

export async function pass(
  runner: Runner,
  { announceIdle = true, limit = Infinity, reference = "" }: Passing = {},
): Promise<HistoryEntry[]> {
  try {
    return await new Pass(runner, limit).run(reference, announceIdle)
  } finally {
    // Whoever called may close the board, or end: what was said last would go with it.
    await runner.outward.settled()
  }
}

class Pass {
  readonly #runner: Runner
  readonly #queue: Queue
  readonly #hand: InHand
  readonly #done: HistoryEntry[] = []
  readonly #flight = new Set<Promise<void>>()
  readonly #carried = new Set<string>()
  #publishing: Errands[] = []
  #remaining: number

  constructor(runner: Runner, limit: number) {
    this.#runner = runner
    this.#remaining = limit
    this.#queue = new Queue(runner)
    this.#hand = new InHand((id) => runner.releaseProfiles({ id }))
  }

  async run(reference: string, announceIdle: boolean): Promise<HistoryEntry[]> {
    const runner = this.#runner
    runner.claimed.clear()
    await answers(runner)
    let queued: TicketRecord[]
    if (reference) queued = this.#requested(reference)
    else {
      if (!runner.dryRun) for (const { project, ticket, work } of orphans(runner)) this.#take(ticket, project, work)
      await this.#upkeep()
      queued = await this.#read()
      if (queued.length > 0) runner.say(`${queued.length} ticket(s) ready.`)
    }
    let isIdle = announceIdle && !reference && queued.length === 0
    // Said here and not as the board is read: a pass with nothing to do would repeat it forever.
    if (queued.length > 0) for (const warning of runner.ledger.workspace().warnings) runner.say(`  ! ${warning}`)
    const refills = !reference && !runner.dryRun
    let talking: Promise<void> | null = null
    let hasTalked = !refills
    for (;;) {
      if (await this.#fill(queued)) queued = []
      if (!hasTalked) talking = this.#talk()
      hasTalked = true
      this.#queue.explain(queued, this.#width, { limited: this.#remaining <= 0, over: this.#flight.size === 0 })
      if (this.#flight.size === 0) {
        if (!talking) {
          if (isIdle && this.#done.length === 0) this.#announceIdle()
          return this.#done
        }
        await talking
        talking = null
        // A blocked ticket may have been put back.
        queued = await this.#read()
        isIdle &&= queued.length === 0
        continue
      }
      await Promise.race(this.#flight)
      if (!refills) continue
      await this.#validated()
      this.#record(await releaseWaiting(runner))
      await advanceWorkflows(runner)
      queued = await this.#read()
    }
  }

  #announceIdle(): void {
    const later = this.#queue.waitingOn.size
    this.#runner.say(`No ticket ready${later ? `, ${later} waiting` : ""}.`)
  }

  get #width(): number {
    return Math.max(1, this.#runner.config.runner.max_concurrent)
  }

  /** What costs no session, before the queue is read. */
  async #upkeep(): Promise<void> {
    const runner = this.#runner
    runner.lookAgain()
    await sendDigest(runner)
    if (!runner.isPaused()) this.#done.push(...(await new Transitions(runner).run()))
    if (!runner.dryRun) {
      sweep(runner)
      await closeMerged(runner)
      await runner.tidy()
    }
    await this.#validated()
    this.#done.push(...bornOfSchedules(runner))
    // Before the queue is read: the nodes whose turn has come are in ready then.
    await advanceWorkflows(runner)
    this.#record(await releaseWaiting(runner))
  }

  /** The comments that wait, then the blocked tickets: once a pass, beside its places. */
  async #talk(): Promise<void> {
    const runner = this.#runner
    if (runner.isPaused() || !(await runner.room.forASession())) return
    this.#done.push(...(await converse(runner)), ...(await unblock(runner)))
  }

  async #validated(): Promise<void> {
    const { errands, settled } = await readValidated(this.#runner, this.#carried)
    this.#record(settled)
    for (const { ticket } of errands) this.#carried.add(ticket.id)
    this.#publishing.push(...errands)
  }

  /** Fill the free places; true when nothing new may start, and what was queued is parked. */
  async #fill(queued: TicketRecord[]): Promise<boolean> {
    const runner = this.#runner
    const { allowance, room } = runner
    if (runner.isPaused()) return true
    const isFree = () => this.#flight.size < this.#width
    while (this.#publishing.length + queued.length > 0 && isFree()) {
      if (await runner.underReserve()) {
        this.#record(await allowance.park(queued))
        this.#publishing = []
        return true
      }
      if (!(await room.forASession())) return false
      const errand = this.#publishing.shift()
      if (errand) {
        const { ticket } = errand
        this.#take(ticket.id, "", () => runner.guarded(ticket, () => carryOut(runner, errand)))
        continue
      }
      if (this.#remaining <= 0) return false
      const ticket = await this.#queue.pick(queued, this.#hand)
      if (!ticket) return false
      this.#remaining -= 1
      await this.#start(ticket)
    }
    return false
  }

  async #start(ticket: TicketRecord): Promise<void> {
    const runner = this.#runner
    runner.claimed.add(ticket.id)
    const job = await runner.guarded(ticket, () => prepare(runner, ticket) as Promise<HistoryEntry | null>)
    if (isPrepared(job)) {
      const project = await inRepository(runner, ticket)
      this.#take(ticket.id, project, () => runner.guarded(ticket, () => execute(runner, job)))
      return
    }
    if (job) this.#record([job])
    this.#hand.leave(ticket.id)
    runner.claimed.delete(ticket.id)
  }

  #take(ticket: string, project: string, work: () => Promise<HistoryEntry | null>): void {
    const { claimed } = this.#runner
    this.#hand.take(ticket, project)
    claimed.add(ticket)
    const flying: Promise<void> = work()
      .then((result) => {
        if (result) this.#record([result])
      })
      .finally(() => {
        this.#flight.delete(flying)
        this.#hand.leave(ticket)
        claimed.delete(ticket)
      })
    this.#flight.add(flying)
    this.#runner.places = this.#flight.size
  }

  async #read(): Promise<TicketRecord[]> {
    const { claimed, say } = this.#runner
    try {
      const { dated, tickets } = await this.#queue.read()
      const fresh = tickets.filter(({ id }) => !this.#hand.has(id))
      this.#queue.holdRunning(tickets, this.#hand)
      const held = [...fresh, ...dated.map(({ ticket }) => ticket)].map(({ id }) => id)
      for (const id of [...held, ...this.#queue.waitingOn.keys()]) claimed.add(id)
      return fresh
    } catch (error) {
      if (!isRefusal(error)) throw error
      say(`  ! the board could not be read: ${firstLine(error)}`)
      return []
    }
  }

  #requested(reference: string): TicketRecord[] {
    const { board, say } = this.#runner
    const ticket = resolveTicket(board, reference)
    if (!ticket) throw new StoreError(`no such page: ${reference}`)
    if (ticket.status === STATUS.cancelled) say(`Requested ticket is cancelled — not run: ${titleOf(ticket)}`)
    else {
      say(`Requested ticket: ${titleOf(ticket)}`)
      return [ticket]
    }
    return []
  }

  #record(entries: readonly HistoryEntry[]): void {
    for (const entry of entries) {
      this.#done.push(entry)
      if (entry["status"] !== "dry-run") recordOutcome(this.#runner.board, entry)
    }
  }
}
