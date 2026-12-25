/** What every command says on a terminal, and in what colour — `commands/terminal.py`. */

import { publicId, parseTimestamp, round, shortId } from "@ponos/core"
import { type Database, getTicket, type Pause } from "@ponos/db"

const inColour = (code: string) => (process.stdout.isTTY ? `\u001b[${code}m` : "")

export const BOLD = inColour("1")
export const DIM = inColour("2")
export const GREEN = inColour("32")
export const RED = inColour("31")
export const YELLOW = inColour("33")
export const RESET = inColour("0")

/** A command that stops there: its code, and what it says on the way out. */
export class Exit extends Error {
  readonly code: number

  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

export const say = (line = ""): void => void process.stdout.write(`${line}\n`)
export const complain = (line: string): void => void process.stderr.write(`${line}\n`)

export const ok = (message: string): void => say(`  ${GREEN}✓${RESET} ${message}`)
export const bad = (message: string): void => say(`  ${RED}✗${RESET} ${message}`)
export const warn = (message: string): void => say(`  ${YELLOW}!${RESET} ${message}`)
/** Already there, and left alone: worth one dim line, not a green tick. */
export const kept = (message: string): void => say(`  ${DIM}·${RESET} ${message}`)
export const title = (message: string): void => say(`${BOLD}${message}${RESET}`)
export const dim = (message: string): string => `${DIM}${message}${RESET}`

/** What was asked, not done, and why; the exit code of it. */
export function refused(why: unknown): 1 {
  complain(`${RED}refused:${RESET} ${why instanceof Error ? why.message : String(why)}`)
  return 1
}

/** What was asked makes no sense, or cannot be read: the code of a mistyped command. */
export function mistaken(why: unknown): 2 {
  complain(`${RED}error:${RESET} ${why instanceof Error ? why.message : String(why)}`)
  return 2
}

/** Blocked is not a failure: it is a ticket waiting for you. */
export function colourOf(status: string): string {
  return new Map([["done", GREEN], ["failed", RED], ["blocked", YELLOW]]).get(status) ?? DIM
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const two = (value: number) => String(value).padStart(2, "0")

export const clock = (at: Date): string => `${two(at.getHours())}:${two(at.getMinutes())}`
export const day = (at: Date): string => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
/** `2026-09-14 09:00`, on this machine's clock. */
export const minute = (at: Date): string => `${day(at)} ${clock(at)}`

/** A time on the local clock: the hour today, the day too otherwise. */
export function moment(at: Date, now = new Date()): string {
  const hour = clock(at)
  return day(at) === day(now) ? hour : `${DAYS[at.getDay()]} ${two(at.getDate())} ${MONTHS[at.getMonth()]} ${hour}`
}

/** A duration the way you would say it: `4 h 54 min`, `3 min`, `12 s`. */
export function span(seconds: number): string {
  const whole = Math.max(0, round(seconds))
  const [days, hours, minutes] = [Math.floor(whole / 86_400), Math.floor(whole / 3600) % 24, Math.floor(whole / 60) % 60]
  if (days > 0) return `${days} d ${hours} h`
  if (hours > 0) return `${hours} h ${minutes} min`
  return minutes > 0 ? `${minutes} min` : `${whole} s`
}

export const secondsSince = (at: Date): number => (Date.now() - at.getTime()) / 1000

/** `paused since 14:32 by Léa, until Tue 01 Dec 09:00`, as `status` and `pause` say it. */
export function pausedLine({ by, mode, since, until }: Pause): string {
  const [from, end] = [parseTimestamp(since), until ? parseTimestamp(until) : null]
  return [
    "Ponos is paused",
    from && ` since ${moment(from)}`,
    by && ` by ${by}`,
    end ? `, until ${moment(end)}` : ", until `ponos resume`",
    mode === "now" && " — sessions in flight were paused too",
  ]
    .filter(Boolean)
    .join("")
}

/** `PON-142`, or the eight characters a ticket used to be said with. */
export function publicName(board: Database, ticket: string): string {
  const found = ticket ? getTicket(board, ticket) : null
  return (found && publicId(found)) || shortId(ticket)
}
