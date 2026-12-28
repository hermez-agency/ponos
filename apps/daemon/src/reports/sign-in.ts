/**
 * The CLI's sign-in, asked beside the places — `reports.py`.
 *
 * Asked of `claude auth status`, never of a session: a queue that is empty, a pause for credit
 * or the reserve start none, so nothing else would find the sign-in gone. The `login` wait is
 * the one place the answer is kept.
 */

import { spareProvider } from "@ponos/core/agent"
import { listTickets } from "@ponos/db"

import { SPARE_NAMES } from "../health/claude.ts"
import { LOGIN, providerOf } from "../provider.ts"
import { type CreditDesk, isRefusal } from "./desk.ts"
import { announce } from "./tell.ts"
import { clock, day, dayAndClock, nowSeconds } from "./time.ts"

const HOUR = 3600
/** At most this often, whoever asks. */
const CHECK_EVERY = 300
/** While it lasts, the phones are told again an hour in, then every four hours. */
const FIRST_REMINDER = HOUR
const REMINDER_EVERY = 4 * HOUR
/** A sign-in has a fixed end: said once a day in its last three. */
const ENDING_NOTICE = 72 * HOUR
/** The longest a wait is held without news. */
export const LONGEST_WAIT = 6 * HOUR

/** One for as long as the runner lives: when it last asked. */
export class SignIn {
  readonly #desk: CreditDesk
  #checkedAt = 0
  #checking = false

  constructor(desk: CreditDesk) {
    this.#desk = desk
  }

  /** A CLI that did not answer says nothing either way, and changes nothing. */
  async check({ force = false } = {}): Promise<void> {
    const desk = this.#desk
    if (providerOf(desk.config) !== "cli" || this.#checking) return
    if (!force && nowSeconds() - this.#checkedAt < CHECK_EVERY) return
    this.#checking = true
    this.#checkedAt = nowSeconds()
    try {
      const found = await desk.login()
      if (!found.answered) return
      if (!found.ok) return signedOut(desk)
      signedInAgain(desk)
      ending(desk, found.endsAt)
    } finally {
      this.#checking = false
    }
  }

  /** Did the usage go unread because the sign-in is gone, rather than for any other reason? */
  async isGone(): Promise<boolean> {
    const { usage, waits } = this.#desk
    if (waits.held("login")) return true
    if (!usage.tokenExpired()) return false
    await this.check()
    return waits.held("login") > 0
  }
}

/**
 * The sign-in is gone: said once however many sessions die on it, then reminded. The wait is
 * pushed back each time it is found still gone, so that it never lapses into a second episode.
 */
export function signedOut(desk: CreditDesk): void {
  const { voice, waits } = desk
  const now = nowSeconds()
  if (waits.holdOnce("login", now + LONGEST_WAIT)) {
    waits.release("login-reminded")
    desk.say(`  ⏸ signed out of Claude — nothing is run until \`${LOGIN}\``)
    announce(desk, voice.say("signed-out"), waitingDetail(desk, now))
    return
  }
  waits.extend("login", now + LONGEST_WAIT)
  const began = waits.since("login") || now
  const reminded = waits.since("login-reminded")
  const due = reminded ? now - reminded >= REMINDER_EVERY : now - began >= FIRST_REMINDER
  if (!due) return
  waits.hold("login-reminded", now + REMINDER_EVERY)
  announce(desk, voice.say("signed-out-still"), waitingDetail(desk, began))
}

function waitingDetail(desk: CreditDesk, began: number): string {
  const waiting = desk.voice.count(ticketsWaiting(desk), "ticket")
  const said = desk.voice.say("signed-out-waiting", { command: LOGIN, since: dayAndClock(began), waiting })
  const spare = spareProvider(desk.config)
  return spare ? `${said} ${desk.voice.say("signed-out-spare", { name: SPARE_NAMES[spare] })}` : said
}

/** Ready, or waiting for credit: what a sign-in that is gone holds up. */
function ticketsWaiting({ board }: CreditDesk): number {
  try {
    return listTickets(board).filter(({ status, waiting }) => status === "ready" || waiting).length
  } catch (error) {
    if (!isRefusal(error)) throw error
    return 0
  }
}

/** The sign-in is back: the wait lifted, and said once, with how long it lasted. */
export function signedInAgain(desk: CreditDesk): void {
  const { voice, waits } = desk
  const began = waits.since("login")
  if (!waits.release("login")) return
  waits.release("login-reminded")
  desk.say("  ▶ signed in to Claude again — carrying on")
  const lasted = voice.lasted(began ? nowSeconds() - began : 0)
  announce(desk, voice.say("signed-in-again"), voice.say("signed-in-again-detail", { lasted }))
}

function ending(desk: CreditDesk, endsAt: number): void {
  const now = nowSeconds()
  if (!endsAt || endsAt - now > ENDING_NOTICE) return
  if (!desk.waits.holdOnce("login-ending", now + 24 * HOUR)) return
  const end = { day: day(endsAt), hour: clock(endsAt) }
  desk.say(`  ! the Claude sign-in ends on ${end.day} at ${end.hour} — \`${LOGIN}\` before`)
  announce(desk, desk.voice.say("login-ending"), desk.voice.say("login-ending-detail", { ...end, command: LOGIN }))
}
