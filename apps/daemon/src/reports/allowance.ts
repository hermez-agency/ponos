/**
 * Whether anything new may be started: the subscription spent outright, the share of it kept
 * in reserve, and the day's spending limit — `reports.py`.
 *
 * Asked again at every free place: a pass lasts as long as its longest session, and the
 * sessions in flight are what fills the window. What costs nothing is still done: a validated
 * pull request is merged, the board is swept. What is said out loud is held to once by the
 * wait itself, since the process that follows must stay quiet too.
 */

import { titleOf } from "@ponos/core"
import type { HistoryEntry, TicketRecord } from "@ponos/db"

import { setColumns } from "./columns.ts"
import { comment } from "./comments.ts"
import { waitsForCredits } from "./credits.ts"
import type { CreditDesk } from "./desk.ts"
import { LONGEST_WAIT, signedInAgain, type SignIn } from "./sign-in.ts"
import { announce } from "./tell.ts"
import { clock, dayAndClock, nextMidnight, nowSeconds } from "./time.ts"

/** The share of the day's limit from which it is said to be coming. */
const NEAR = 0.8
/** How long a window that names no end stops the runner before it is asked again. */
const BLIND_WAIT = 15 * 60

/** One for as long as the runner lives: what it has already warned of. */
export class Allowance {
  readonly #desk: CreditDesk
  readonly #signIn: SignIn
  #unknownSaid = false

  constructor(desk: CreditDesk, signIn: SignIn) {
    this.#desk = desk
    this.#signIn = signIn
  }

  /** The moment nothing new may be started until, 0 while there is room. */
  async underReserve(): Promise<number> {
    return (await this.waitingForCredits()) || (await this.reserve()) || this.budgetReached()
  }

  /** The moment the credits come back. Reading it is what ends the wait, and says so. */
  async waitingForCredits(): Promise<number> {
    const desk = this.#desk
    if (!waitsForCredits(desk.config)) return 0
    // Asked of the CLI rather than of a clock: nobody knows when you will sign in again.
    const signedOut = desk.waits.held("login")
    if (signedOut) {
      if (!(await desk.login()).ok) return signedOut
      signedInAgain(desk)
    }
    const until = desk.waits.held("spent")
    if (until) return until
    if (desk.waits.release("spent")) desk.say("  ▶ the credits are back — carrying on")
    return 0
  }

  /** The next midnight, once `budget.daily_usd` has been spent. A session begun under it finishes. */
  budgetReached(): number {
    const { config, say, spentToday, voice, waits } = this.#desk
    const limit = config.budget.daily_usd
    if (limit <= 0) return 0
    const [spent, until] = [spentToday(), nextMidnight()]
    if (spent < limit) {
      if (waits.release("budget")) say("  ▶ a new day — carrying on")
      if (spent >= limit * NEAR) this.#nearBudget(spent, limit, until)
      return 0
    }
    if (waits.holdOnce("budget", until)) {
      const when = clock(until)
      say(`  ⏸ ${spent.toFixed(2)} $ spent today, limit ${limit.toFixed(2)} $ — nothing new until ${when}`)
      const said = { spent: voice.money(spent), limit: voice.money(limit), when }
      announce(this.#desk, voice.say("budget-reached"), voice.say("budget-reached-detail", said))
    }
    return until
  }

  #nearBudget(spent: number, limit: number, until: number): void {
    const { dryRun, say, voice, waits } = this.#desk
    if (dryRun || !waits.holdOnce("budget-near", until)) return
    say(`  ! ${spent.toFixed(2)} $ spent today, close to the limit of ${limit.toFixed(2)} $`)
    const said = { spent: voice.money(spent), limit: voice.money(limit), percent: Math.floor((spent * 100) / limit) }
    announce(this.#desk, voice.say("budget-near"), voice.say("budget-near-detail", said))
  }

  /**
   * The moment the reserve lifts: `credit_reserve_percent` is the share of the window left
   * for the terminal you open yourself. A reading nobody could take is a warning, not a stop.
   */
  async reserve(): Promise<number> {
    const { config, say, usage, voice, waits } = this.#desk
    if (!waitsForCredits(config)) return 0
    const reading = await usage.used()
    if (!reading) return this.#unread()
    waits.release("usage-unknown")
    const reserved = config.runner.credit_reserve_percent
    const used = reading.percent.toFixed(0)
    if (reading.percent < 100 - reserved) {
      if (waits.release("reserve")) {
        say(`  ▶ ${used}% of the subscription spent — carrying on`)
        announce(this.#desk, voice.say("credit-again"), voice.say("credit-again-detail", { used }))
      }
      return 0
    }
    const until = reading.resetsAt || nowSeconds() + BLIND_WAIT
    if (!waits.held("reserve")) {
      waits.hold("reserve", until)
      const when = clock(until)
      say(`  ⏸ ${used}% of the subscription spent, ${reserved}% reserved — nothing new until ${when}`)
      const said = voice.say("reserve-reached-detail", { used, reserve: reserved, when })
      announce(this.#desk, voice.say("reserve-reached"), said)
    }
    return until
  }

  async #unread(): Promise<number> {
    const { say, usage, voice, waits } = this.#desk
    // Not an unknown: `signed-out` is the one thing the phones are told about it.
    if (await this.#signIn.isGone()) return waits.held("login")
    const seen = usage.lastRead()
    if (!this.#unknownSaid) {
      this.#unknownSaid = true
      const since = seen ? `last read ${dayAndClock(seen)}` : "never read"
      say(`  ! subscription usage unknown — ${since} — carrying on without the reserve`)
    }
    // To the phone once for the whole outage: nothing else says the reserve is not holding.
    if (waits.holdOnce("usage-unknown", nowSeconds() + LONGEST_WAIT)) {
      const since = seen ? dayAndClock(seen) : voice.say("usage-never")
      announce(this.#desk, voice.say("usage-unknown"), voice.say("usage-unknown-detail", { since }))
    }
    return 0
  }

  /**
   * Tick the tickets nothing could be started for, and leave them where they are: a ready
   * column that stays full with nothing running reads as a broken runner. Once each, and
   * nobody is asked anything. `until` is the moment waited for; unnamed, it is whichever wait
   * is standing.
   */
  async park(tickets: readonly TicketRecord[], until = 0): Promise<HistoryEntry[]> {
    const desk = this.#desk
    const { dryRun, voice, waits } = desk
    if (dryRun) return []
    const when = clock(until || (await this.underReserve()) || waits.held("spent"))
    // The day's limit has its own sentence: that money is not missing, only not to be spent.
    const phrase = this.budgetReached() ? "budget-parked" : waits.held("login") ? "login-parked" : "credit-parked"
    const why = voice.say(phrase, { when })
    return tickets
      .filter(({ waiting }) => !waiting)
      .map((ticket) => {
        desk.say(`  ⏸ ${titleOf(ticket)} — ${why}`)
        // Its session is emptied, which tells it from a ticket `requeue` ticked: nothing was
        // started, so what the column holds is a conversation that ended.
        setColumns(desk, ticket, { waiting: true, session: "" })
        comment(desk, ticket, voice.report(voice.verdict("waiting", why)))
        return {
          ticket: titleOf(ticket),
          id: ticket.id,
          status: "waiting",
          reason: `out of credit until ${when}`,
        }
      })
  }
}
