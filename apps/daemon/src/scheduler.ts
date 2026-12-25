/**
 * The loop that never ends: places filled the moment they free up, and the upkeep beside them
 * — `scheduler.py`.
 *
 * `runner.max_concurrent` sessions run side by side, and a place is taken again as soon as one
 * ends: a ticket put in ready starts within seconds, not at the next pass. What costs no
 * session — merging, sweeping, tidying, giving birth to the scheduled tickets — is a round of
 * its own, so that a slow `gh` never keeps a place empty. Neither do the short sessions around
 * the tickets: an « On » prompt goes with that round; an answer to a comment, the condition of a
 * workflow and a pass of ideas each go on their own, one at a time.
 *
 * **One turn at a time touches the queue.** The Python has a thread per place and locks; here
 * everything runs in one, and what could go wrong is a decision taken on what was read before
 * an `await`. So a ticket is put in hand before anything is awaited for it, and its claim
 * reads its status again.
 *
 * **It stops without ending the sessions.** Asked to restart, it waits for what a restart
 * would lose — an errand, a merge, a preparation — and leaves the tickets' own sessions to be
 * taken back (`adoption.ts`). Asked to stop, it waits a minute at most.
 */

import { firstLine, kindOf, STATUS, titleOf } from "@ponos/core"
import {
  currentPause,
  endPause,
  expiredPause,
  getTicket,
  type HistoryEntry,
  keepPlaces,
  listTickets,
  type Pause,
  recordOutcome,
  Replies,
  resolveTicket,
  type TicketRecord,
} from "@ponos/db"

import { orphans } from "./adoption.ts"
import { answers } from "./answers.ts"
import { inRepository } from "./board/desk.ts"
import { InHand } from "./board/in-hand.ts"
import { type Dated, Queue } from "./board/queue.ts"
import { closeMerged, releaseWaiting, sweep } from "./board/upkeep.ts"
import { rotateLogs } from "./cleanup.ts"
import type { Errands } from "./delivery/merge.ts"
import { carryOut, readValidated } from "./delivery/validated.ts"
import { sendDigest } from "./digest.ts"
import { execute } from "./execution.ts"
import { lookForIdeas } from "./ideas.ts"
import { installNewer } from "./installed/newer.ts"
import { answerLaunch, type Launch, pendingLaunches } from "./launches.ts"
import { log } from "./log.ts"
import { settleOrca } from "./orca.ts"
import { prepare } from "./preparation.ts"
import type { PreparedJob } from "./preparation/desk.ts"
import { bornOfSchedules } from "./recurrence.ts"
import { converse } from "./replies.ts"
import { isRefusal } from "./reports/desk.ts"
import { nowSeconds } from "./reports/time.ts"
import type { Runner } from "./runner.ts"
import { Transitions } from "./transitions.ts"
import { unblock } from "./unblocking.ts"
import { advanceWorkflows } from "./workflow-runs.ts"

/** In seconds. */
const TIMES = {
  /** Between two counts of the ready column, for whoever writes there without telling. */
  look: 2,
  /** Between two readings of the tickets waiting for another. */
  release: 10,
  /** How long a stop waits for what cannot be taken back. */
  grace: 60,
  rotation: 3600,
  signIn: 300,
  /** Between two looks at the hour of the next pass of ideas. */
  ideas: 60,
  /** Between two looks at whether the remote is to be asked for a newer version. */
  update: 60,
  /** The longest the loop sleeps when nothing wakes it. */
  turn: 0.5,
}

/** What goes on beside the places, each one at a time. */
type Beside = "upkeep" | "talk" | "workflows" | "ideas" | "update"

type Stall = "login" | "credits" | "reserve" | "budget"

const STALLED: Record<Stall, string> = {
  login: "signed out of Claude — nothing new is started until `claude auth login`",
  credits: "out of credit — nothing new is started until it is back",
  reserve: "the reserve is reached — nothing new is started until the window rolls over",
  budget: "today's spending limit is reached — nothing new is started before midnight",
}

export type Ending = "stop" | "reload"

/** What is asked of the loop from outside: a signal, the socket, a configuration saved. */
export class Signals {
  #ending: Ending | "" = ""
  #woken = false
  #upkeep = false
  readonly #sleeping = new Set<() => void>()

  /** A stop asked after a restart wins: whoever stops the service wants it stopped. */
  end(ending: Ending): void {
    if (this.#ending !== "stop") this.#ending = ending
    this.wake()
  }
  get ending(): Ending | "" {
    return this.#ending
  }

  /** Look at the board now, and start the upkeep round again. */
  nudge(): void {
    this.#upkeep = true
    this.wake()
  }

  wake(): void {
    this.#woken = true
    for (const go of this.#sleeping) go()
  }

  taken(): boolean {
    const was = this.#woken
    this.#woken = false
    return was
  }

  upkeepAsked(): boolean {
    const was = this.#upkeep
    this.#upkeep = false
    return was
  }

  /** Sleep that long at most, or until the next wake. */
  sleep(seconds: number): Promise<void> {
    return new Promise((over) => {
      const go = () => {
        clearTimeout(late)
        this.#sleeping.delete(go)
        over()
      }
      const late = setTimeout(go, seconds * 1000)
      this.#sleeping.add(go)
    })
  }
}

/** What one place is taken by. */
interface Place {
  kind: "ticket" | "publication"
  ticket: string
  title: string
  /** The project whose repository it works in, "" for none. */
  project: string
  since: number
}

export class Scheduler {
  readonly #runner: Runner
  readonly #signals: Signals
  readonly #hand = new InHand((id) => this.#runner.releaseProfiles({ id }))
  readonly #queue: Queue
  readonly #places = new Set<Place>()
  /** The validated tickets handed to a place, or about to be: publishing twice is the one mistake. */
  readonly #carried = new Set<string>()
  readonly #parked = new Set<string>()
  #publishing: Errands[] = []
  #queued: TicketRecord[] = []
  #dated: Dated[] = []
  #projects = new Map<string, string>()
  /** The places taken over the limit, by a launch that said so. */
  #pastLimit = 0
  #freed = false
  #pause: Pause | null = null
  #pauseSaid = ""
  #ready: string | null = null
  #stall: Stall | "" = ""
  #stallReadAt = 0
  #snapshot = ""
  readonly #transitions: Transitions
  readonly #replies: Replies
  /** The newest comment there was when the threads were last read. */
  #heard = -1
  /** What is under way beside the places: a restart would lose it. */
  readonly #beside = new Set<Beside>()
  #at = { look: 0, count: 0, release: 0, upkeep: 0, talk: 0, workflows: 0, ideas: 0, update: 0, talked: 0, signIn: 0, rotation: 0, ending: 0 }

  constructor(runner: Runner, signals: Signals) {
    this.#runner = runner
    this.#signals = signals
    this.#queue = new Queue(runner)
    this.#transitions = new Transitions(runner)
    this.#replies = new Replies(runner.board)
  }

  /** Hold the places until it is asked to end: what it was asked. */
  async serve(): Promise<Ending> {
    this.#pause = currentPause(this.#runner.state)
    this.#pauseSaid = this.#pause?.since ?? ""
    for (const { project, ticket, title, work } of orphans(this.#runner)) {
      this.#occupy({ kind: "ticket", ticket, title, project }, work)
    }
    for (;;) {
      const { ending } = this.#signals
      if (ending) {
        if (this.#mayEnd(ending)) return ending
      } else await this.#turn()
      await this.#signals.sleep(TIMES.turn)
    }
  }

  async #turn(): Promise<void> {
    const now = nowSeconds()
    const { interval_seconds: interval } = this.#runner.config.runner
    let asked = this.#signals.taken()
    if (this.#signals.upkeepAsked()) this.#at.upkeep = 0
    this.#checkSignIn(now)
    this.#aside("upkeep", interval, () => this.#round())
    this.#aside("workflows", TIMES.look, () => advanceWorkflows(this.#runner))
    this.#aside("ideas", TIMES.ideas, () => lookForIdeas(this.#runner))
    this.#aside("update", TIMES.update, () => this.#update())
    if (this.#halt()) asked = true
    if (now - this.#at.release >= TIMES.release) {
      this.#at.release = now
      await this.#release()
    }
    if (now - this.#at.count >= TIMES.look) {
      this.#at.count = now
      if (this.#readyChanged()) asked = true
    }
    if (this.#freed || asked || now - this.#at.look >= interval) {
      this.#freed = false
      this.#at.look = now
      await this.#look()
    }
    for (const launch of pendingLaunches()) await this.#launch(launch)
    await this.#fill()
    // After the board was looked at: a comment on a queued ticket is going into its prompt.
    this.#aside("talk", TIMES.look, () => this.#talk(interval))
    this.#keepSnapshot()
  }

  // -- the places ---------------------------------------------------------------------

  get #width(): number {
    return Math.max(1, this.#runner.config.runner.max_concurrent)
  }
  get #perProject(): number {
    return Math.max(1, this.#runner.config.runner.max_concurrent_per_project)
  }
  get #isFree(): boolean {
    return this.#places.size - this.#pastLimit < this.#width
  }

  #occupy(taken: Omit<Place, "since">, work: () => Promise<HistoryEntry | null>): void {
    const { claimed } = this.#runner
    const place = { ...taken, since: nowSeconds() }
    const { kind, project, ticket } = place
    this.#hand.take(ticket, kind === "ticket" ? project : "")
    claimed.add(ticket)
    this.#places.add(place)
    this.#runner.places = this.#places.size
    void work()
      .then((result) => {
        if (result) this.#record([result])
      })
      .catch((error: unknown) => log.error(`a place ended on an exception: ${stackOf(error)}`))
      .finally(() => {
        this.#places.delete(place)
        this.#runner.places = this.#places.size
        if (kind === "publication") this.#carried.delete(ticket)
        claimed.delete(ticket)
        this.#hand.leave(ticket)
        this.#freed = true
        this.#signals.wake()
      })
  }

  #record(entries: readonly HistoryEntry[]): void {
    for (const entry of entries) if (entry["status"] !== "dry-run") recordOutcome(this.#runner.board, entry)
  }

  async #fill(): Promise<void> {
    const runner = this.#runner
    this.#pastLimit = Math.max(0, Math.min(this.#pastLimit, this.#places.size - this.#width))
    const wanted = this.#publishing.length > 0 || this.#queued.length > 0
    if (this.#pause || !this.#isFree || !wanted) return this.#queue.explain(this.#queued, this.#width)
    if (await this.#stalled()) {
      const fresh = this.#queued.filter(({ id }) => !this.#parked.has(id))
      if (fresh.length > 0) this.#record(await runner.allowance.park(fresh))
      for (const { id } of fresh) this.#parked.add(id)
      return
    }
    this.#parked.clear()
    while (this.#publishing.length > 0 && this.#isFree && (await runner.room.forASession())) {
      const errand = this.#publishing.shift()
      if (!errand) break
      const { ticket } = errand
      // Named a while ago, when every place was taken: moved since, its validation is taken back.
      if (getTicket(runner.board, ticket.id)?.status !== STATUS.validated) {
        this.#carried.delete(ticket.id)
        continue
      }
      this.#occupy({ kind: "publication", ticket: ticket.id, title: titleOf(ticket), project: "" }, () =>
        runner.guarded(ticket, () => carryOut(runner, errand)),
      )
    }
    while (this.#queued.length > 0 && this.#isFree && !this.#signals.ending && (await runner.room.forASession())) {
      const picked = await this.#queue.pick(this.#queued, this.#hand)
      if (!picked) break
      await this.#start(picked)
    }
    this.#queue.explain(this.#queued, this.#width)
  }

  /** Prepare a ticket already in hand, here and now, and give it its place; whether it took one. */
  async #start(ticket: TicketRecord): Promise<boolean> {
    const runner = this.#runner
    runner.claimed.add(ticket.id)
    const job = await runner.guarded(ticket, () => prepare(runner, ticket) as Promise<HistoryEntry | null>)
    if (!isPrepared(job)) {
      if (job) this.#record([job])
      this.#hand.leave(ticket.id)
      runner.claimed.delete(ticket.id)
      return false
    }
    const project = await inRepository(runner, ticket)
    this.#occupy({ kind: "ticket", ticket: ticket.id, title: titleOf(ticket), project }, () =>
      runner.guarded(ticket, () => execute(runner, job)),
    )
    return true
  }

  // -- the board ----------------------------------------------------------------------

  async #look(): Promise<void> {
    const runner = this.#runner
    let read: Awaited<ReturnType<Queue["read"]>>
    try {
      read = await this.#queue.read()
    } catch (error) {
      if (!isRefusal(error)) throw error
      runner.say(`  ! the board could not be read: ${firstLine(error)}`)
      return
    }
    const known = new Set(this.#queued.map(({ id }) => id))
    const projects = new Map<string, string>()
    for (const ticket of read.tickets) projects.set(ticket.id, await inRepository(runner, ticket))
    // Read once nothing more is awaited: a ticket may have been put in hand meanwhile.
    const fresh = read.tickets.filter(({ id }) => !this.#hand.has(id))
    this.#queue.holdRunning(read.tickets, this.#hand)
    this.#projects = projects
    this.#queued = fresh
    this.#dated = read.dated
    runner.claimed.clear()
    const held = [...fresh, ...read.dated.map(({ ticket }) => ticket)].map(({ id }) => id)
    for (const id of [...this.#hand.tickets, ...held, ...this.#queue.waitingOn.keys()]) runner.claimed.add(id)
    const count = fresh.filter(({ id }) => !known.has(id)).length
    if (count > 0) runner.say(`↺ ${count} ticket(s) ready — ${fresh.length} in the queue`)
    // The sessions taken back are in hand by now, and keep theirs.
    runner.sweepProfiles(this.#hand.tickets)
  }

  async #release(): Promise<void> {
    try {
      this.#record(await releaseWaiting(this.#runner))
    } catch (error) {
      if (!isRefusal(error)) throw error
      this.#runner.say(`  ! the waiting tickets could not be read: ${firstLine(error)}`)
    }
  }

  /** Did the ready column change under us? Counted cheaply, and read in full only then. */
  #readyChanged(): boolean {
    let seen: string
    try {
      seen = listTickets(this.#runner.board, { status: STATUS.ready }).map(({ id }) => id).toSorted().join(" ")
    } catch (error) {
      if (!isRefusal(error)) throw error
      return false
    }
    const changed = this.#ready !== null && seen !== this.#ready
    this.#ready = seen
    return changed
  }

  /** What keeps anything new from starting, asked every two seconds and said once. */
  async #stalled(): Promise<Stall | ""> {
    if (nowSeconds() - this.#stallReadAt < TIMES.look) return this.#stall
    this.#stallReadAt = nowSeconds()
    const { allowance, say, waits } = this.#runner
    let cause: Stall | "" = ""
    if (await allowance.waitingForCredits()) cause = "credits"
    else if (await allowance.reserve()) cause = "reserve"
    else if (allowance.budgetReached()) cause = "budget"
    if (cause && waits.held("login")) cause = "login"
    if (cause && cause !== this.#stall) say(`  ⏸ ${STALLED[cause]}`)
    this.#stall = cause
    return cause
  }

  // -- a ticket asked for by hand -------------------------------------------------------

  async #launch({ force, id, ticket: reference }: Launch): Promise<void> {
    const runner = this.#runner
    const ticket = resolveTicket(runner.board, reference)
    if (!ticket) return answerLaunch(id, "refused", "no such ticket")
    if (ticket.status === STATUS.cancelled) return answerLaunch(id, "refused", "cancelled — not run")
    if (this.#hand.has(ticket.id)) return answerLaunch(id, "started", "already running")
    if (this.#pause) return answerLaunch(id, "refused", "Ponos is paused — resume it first")
    const project = await inRepository(runner, ticket)
    const crowded = project !== "" && this.#hand.holding(project) >= this.#perProject
    const full = !this.#isFree || crowded
    if (full && !force) {
      const why = crowded
        ? `${project} already holds ${this.#perProject} place(s)`
        : `all ${this.#width} place(s) are taken`
      return answerLaunch(id, "full", why)
    }
    const busy = runner.takeProfiles(ticket, kindOf(ticket.kind))
    if (busy.length > 0) return answerLaunch(id, "refused", `its browser profile ${busy.join(", ")} is in use`)
    if (full) {
      this.#pastLimit += 1
      runner.say(`  ⇡ ${titleOf(ticket)} — started past the limit, as asked`)
    }
    this.#queued = this.#queued.filter((one) => one.id !== ticket.id)
    this.#hand.take(ticket.id, project)
    if (await this.#start(ticket)) answerLaunch(id, "started")
    else answerLaunch(id, "refused", "it could not be claimed — see its card")
  }

  // -- the pause ------------------------------------------------------------------------

  /** Follow the pause as the console sets it; true when it has just been lifted. */
  #halt(): boolean {
    const { dryRun, say, state, voice } = this.#runner
    const was = this.#pause !== null
    const over = expiredPause(state)
    if (over && !dryRun) this.#resume(over)
    const held = currentPause(state)
    const since = held?.since ?? ""
    if (since !== this.#pauseSaid) {
      if (held) this.#tellPaused(held)
      else if (!dryRun) {
        say("▶ resumed — the queue is looked at again")
        this.#runner.announce(voice.say("runner-resumed"), voice.say("runner-resumed-detail"))
      }
      this.#pauseSaid = since
    }
    this.#pause = held
    return was && held === null
  }

  #tellPaused({ mode, until }: Pause): void {
    const { announce, dryRun, say, voice } = this.#runner
    const end = until ? new Date(until) : null
    const at = end && `${two(end.getHours())}:${two(end.getMinutes())}`
    const [day, month] = end ? [two(end.getDate()), two(end.getMonth() + 1)] : ["", ""]
    say(`⏸ paused${end ? ` until ${end.getFullYear()}-${month}-${day} ${at}` : ""} — nothing new is started`)
    if (dryRun) return
    const when = end ? voice.say("runner-paused-until", { when: `${day}/${month} ${at}` }) : voice.say("runner-paused-by-hand")
    announce(voice.say("runner-paused"), `${when} ${voice.say(mode === "now" ? "runner-paused-now" : "runner-paused-drain")}`)
  }

  /** Its hour has come: what the pause stopped goes back in ready, unless somebody moved it since. */
  #resume(over: Pause): void {
    const { announce, board, say, set, state, voice } = this.#runner
    if (!endPause(state)) return
    let back = 0
    for (const id of over.stopped) {
      const ticket = getTicket(board, id)
      if (ticket?.status !== STATUS.paused) continue
      set(ticket, { status: STATUS.ready })
      back += 1
    }
    say(`▶ the pause has ended${back > 0 ? ` — ${back} ticket(s) back in Ready` : ""}`)
    announce(voice.say("runner-resumed"), voice.say("runner-resumed-on-time"))
    this.#pauseSaid = ""
  }

  // -- beside the places -----------------------------------------------------------------

  #checkSignIn(now: number): void {
    if (now - this.#at.signIn < TIMES.signIn) return
    this.#at.signIn = now
    this.#runner.signIn.check().catch((error: unknown) => log.error(`the sign-in could not be checked: ${stackOf(error)}`))
  }

  /** Start that work if it is due and not still under way, without waiting for it. */
  #aside(what: Beside, every: number, work: () => Promise<unknown>): void {
    if (this.#beside.has(what) || nowSeconds() - this.#at[what] < every) return
    this.#at[what] = nowSeconds()
    this.#beside.add(what)
    void work()
      .catch((error: unknown) => log.error(`${what} stopped on an exception: ${stackOf(error)}`))
      .finally(() => {
        this.#beside.delete(what)
        // What a round brought up is looked at straight away.
        if (what === "upkeep") this.#signals.wake()
      })
  }

  /**
   * The comments and the blocked tickets, once somebody wrote or an interval has passed. Put
   * off, and not forgotten, while nothing new may be started.
   */
  async #talk(interval: number): Promise<void> {
    const runner = this.#runner
    const heard = this.#replies.last()
    if (heard === this.#heard && nowSeconds() - this.#at.talked < interval) return
    if (this.#pause || (await this.#stalled()) || !(await runner.room.forASession())) return
    this.#heard = heard
    this.#at.talked = nowSeconds()
    await converse(runner)
    await unblock(runner)
  }

  async #round(): Promise<void> {
    const runner = this.#runner
    runner.lookAgain()
    await answers(runner)
    await sendDigest(runner)
    runner.allowance.budgetReached()
    // A change made while paused is seen, and run, once resumed.
    if (!runner.isPaused()) await this.#transitions.run()
    if (!runner.dryRun) {
      sweep(runner)
      await closeMerged(runner)
      await runner.tidy()
      if (nowSeconds() - this.#at.rotation >= TIMES.rotation) {
        this.#at.rotation = nowSeconds()
        await rotateLogs(runner)
      }
      await settleOrca()
    }
    // Written in the history where they are made, and born even while paused.
    bornOfSchedules(runner)
    if (runner.isPaused()) return
    const { errands, settled } = await readValidated(runner, this.#carried)
    this.#record(settled)
    for (const { ticket } of errands) this.#carried.add(ticket.id)
    this.#publishing.push(...errands)
    if (errands.length > 0) runner.say(`  ↺ ${errands.length} ticket(s) validated — carried out at the next free place`)
  }

  /** A newer version put in place is taken up by a restart, once what is in flight allows it. */
  async #update(): Promise<void> {
    if (!(await installNewer(this.#runner))) return
    this.#runner.say("    installed — the daemon restarts on it, and takes its sessions back")
    this.#signals.end("reload")
  }

  // -- the end ---------------------------------------------------------------------------

  #mayEnd(ending: Ending): boolean {
    if (!this.#at.ending) {
      this.#at.ending = nowSeconds()
      this.#runner.say(
        ending === "reload"
          ? "↻ restarting on the code on disk once the work in flight allows it"
          : "■ stopping — the sessions in flight carry on, and are taken back later",
      )
    }
    const { conversing } = this.#runner
    // Whoever stops the service wants it stopped; a restart waits for the answer being written.
    if (ending === "stop") for (const turn of conversing.values()) turn.abort()
    const quiet = this.#beside.size === 0 && conversing.size === 0 && [...this.#places].every(({ ticket }) => this.#runner.following.has(ticket))
    return quiet || (ending === "stop" && nowSeconds() - this.#at.ending > TIMES.grace)
  }

  // -- what the console shows -------------------------------------------------------------

  #keepSnapshot(): void {
    const snapshot = this.snapshot()
    const written = JSON.stringify(snapshot)
    if (written === this.#snapshot || this.#runner.dryRun) return
    this.#snapshot = written
    keepPlaces(this.#runner.board, { ...snapshot, pid: process.pid })
  }

  /** The places, whom they are with, and why the rest waits. */
  snapshot() {
    const limit = this.#perProject
    const places = [...this.#places].toSorted((one, other) => one.since - other.since)
    const projects: Record<string, { busy: number; limit: number }> = {}
    for (const { project } of places) if (project) (projects[project] ??= { busy: 0, limit }).busy += 1
    const crowded = (project: string) => project !== "" && this.#hand.holding(project) >= limit
    const stalled = this.#stall === "login" ? "credits" : this.#stall === "budget" ? "reserve" : this.#stall
    return {
      width: this.#width,
      per_project: limit,
      busy: places.map(({ since, ...place }) => ({
        ...place,
        since: Math.round(since),
        adoptable: this.#runner.following.has(place.ticket),
      })),
      free: Math.max(0, this.#width - (places.length - this.#pastLimit)),
      projects,
      queue: [
        ...this.#queued.map((ticket) => {
          const project = this.#projects.get(ticket.id) ?? ""
          return waiting(ticket, (this.#pause && "paused") || stalled || (crowded(project) ? "project" : "places"), project)
        }),
        ...[...this.#queue.waitingOn.values()].map(({ named, ticket }) => ({ ...waiting(ticket, "after"), detail: named })),
        ...this.#dated.map(({ ticket, until }) => ({ ...waiting(ticket, "date"), detail: until.toISOString() })),
      ],
    }
  }
}

/** What a preparation hands back when the ticket is to be run, as opposed to how it ended. */
export const isPrepared = (value: HistoryEntry | PreparedJob | null): value is PreparedJob =>
  value !== null && "workdir" in value

const two = (value: number) => String(value).padStart(2, "0")
const waiting = (ticket: TicketRecord, why: string, project = "") => ({ ticket: ticket.id, title: titleOf(ticket), project, why })

const stackOf = (error: unknown): string => (error instanceof Error ? (error.stack ?? error.message) : String(error))
