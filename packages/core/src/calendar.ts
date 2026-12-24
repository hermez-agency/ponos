/**
 * When what recurs falls next — the calendar of `schedules.py`, without a clock nor a disk of
 * its own: four cadences and a cron line, each answering the first moment *strictly after* the
 * one it is handed.
 *
 * Every hour is one of a wall clock **here**: nine o'clock stays nine o'clock when the clocks
 * change. The arithmetic is therefore done on what the clock shows, and only the moment found
 * is read back as an instant; an hour the change skips is the one after the jump, so that a
 * launch lands late rather than an hour early.
 */

import { trim, words } from "./text.ts"

/** What a cadence may say: a select, so that nobody has to remember the spelling. */
export const CADENCES = ["Hourly", "Daily", "Weekly", "Monthly"] as const
export type Cadence = (typeof CADENCES)[number]

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000]

/** "09:00", "9h30", "9". Anything else is said, rather than guessed at. */
const CLOCK = /^(\d{1,2})\s*(?:[:hH]\s*(\d{1,2})?)?$/

export function cadenceOf(value: string): Cadence | "" {
  return CADENCES.find((name) => name.toLowerCase() === trim(value).toLowerCase()) ?? ""
}

/** What the clock of this machine shows at a moment, as if it were in UTC. */
function wallOf(moment: Date): number {
  return moment.getTime() - moment.getTimezoneOffset() * MINUTE
}

/** The instant a wall clock showed that: past the jump, for an hour the change skipped. */
function instant(wall: number): Date {
  const at = new Date(wall)
  return new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), at.getUTCHours(), at.getUTCMinutes())
}

/** "09:35" → [9, 35]; an empty one is midnight, one nobody can read is null. */
export function clockOf(at: string): [number, number] | null {
  if (!trim(at)) return [0, 0]
  const found = CLOCK.exec(trim(at))
  if (!found) return null
  const [hour, minute] = [Number(found[1]), Number(found[2] ?? 0)]
  return hour < 24 && minute < 60 ? [hour, minute] : null
}

/** Monday → 0, a shortened “Mon” too; null when it names no day. */
export function weekdayOf(day: string): number | null {
  const text = trim(day).toLowerCase()
  const index = text ? WEEKDAYS.findIndex((name) => name.startsWith(text)) : -1
  return index < 0 ? null : index
}

/** "1" to "31"; nothing said is the first of the month. */
export function dayOfMonth(day: string): number | null {
  const text = trim(day)
  if (!text) return 1
  const number = /^\d+$/.test(text) ? Number(text) : 0
  return number >= 1 && number <= 31 ? number : null
}

/** That day of that month, or the last it has: the 31st of February is the 28th, not a month skipped. */
function inMonth(year: number, month: number, day: number): number {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return Date.UTC(year, month, Math.min(day, last))
}

export interface Recurring {
  cadence: string
  at: string
  day: string
}

/** Why a cadence cannot be acted on, in the words `doctor` prints; "" when it can. */
export function cadenceProblem({ cadence, at, day }: Recurring): string {
  const name = cadenceOf(cadence)
  if (!name) return `no cadence the runner knows — one of: ${CADENCES.join(", ")}`
  if (!clockOf(at)) return `“${at}” is not an hour — write it as 09:00`
  if (name === "Weekly" && trim(day) && weekdayOf(day) === null) return `“${day}” is not a day of the week`
  if (name === "Monthly" && dayOfMonth(day) === null) return `“${day}” is not a day of the month — 1 to 31`
  return ""
}

/**
 * The first moment this cadence falls on after `after`, null for one nobody can read. An hourly
 * one keeps only the minute of `at`; a weekly one that names no day means the weekday it is.
 */
export function nextOccurrence({ cadence, at, day }: Recurring, after: Date): Date | null {
  const clock = clockOf(at)
  const name = cadenceOf(cadence)
  if (!clock || !name) return null
  const base = wallOf(after)
  const midnight = Math.floor(base / DAY) * DAY
  const time = clock[0] * HOUR + clock[1] * MINUTE
  /** The first of a series, or the one after it when it is already behind. */
  const following = (first: number, step: number) => instant(first > base ? first : first + step)

  if (name === "Hourly") return following(Math.floor(base / HOUR) * HOUR + clock[1] * MINUTE, HOUR)
  if (name === "Daily") return following(midnight + time, DAY)
  const today = new Date(midnight)
  if (name === "Weekly") {
    const weekday = (today.getUTCDay() + 6) % 7
    const wanted = trim(day) ? weekdayOf(day) : weekday
    return wanted === null ? null : following(midnight + ((wanted - weekday + 7) % 7) * DAY + time, 7 * DAY)
  }
  const wanted = dayOfMonth(day)
  if (wanted === null) return null
  const [year, month] = [today.getUTCFullYear(), today.getUTCMonth()]
  const first = inMonth(year, month, wanted) + time
  return instant(first > base ? first : inMonth(year, month + 1, wanted) + time)
}

/**
 * `hours` after `after`, to the minute: an interval, not the next multiple on the clock, which
 * would give a pass started at 10:30 a second one at 12:00.
 */
export function hoursAfter(hours: number, after: Date): Date {
  return new Date(Math.floor(after.getTime() / MINUTE) * MINUTE + Math.max(1, hours) * HOUR)
}

// -- cron --------------------------------------------------------------------

/** What each of the five fields may hold; the day of the week takes 0 and 7 for Sunday. */
const FIELDS = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
] as const

function cronPart(part: string, low: number, high: number): number[] | null {
  const found = /^(?:(\*)|(\d+)(?:-(\d+))?)(?:\/(\d+)?)?$/.exec(part)
  if (!found) return null
  const [, all, from, to, steps] = found
  const step = steps === undefined ? 1 : Number(steps)
  const start = all ? low : Number(from)
  const stop = all || (to === undefined && steps !== undefined) ? high : Number(to ?? from)
  if (step < 1 || start < low || start > stop || stop > high) return null
  return Array.from({ length: Math.floor((stop - start) / step) + 1 }, (_, index) => start + index * step)
}

function cronFields(expression: string): Set<number>[] | null {
  const fields = words(expression)
  if (fields.length !== FIELDS.length) return null
  const sets: Set<number>[] = []
  for (const [index, [low, high]] of FIELDS.entries()) {
    const parts = (fields[index] ?? "").split(",").map((part) => cronPart(part, low, high))
    if (parts.includes(null)) return null
    sets.push(new Set(parts.flatMap((values) => values ?? [])))
  }
  return sets
}

/** Why this is no cron line the runner reads; "" for one it does. */
export function cronProblem(expression: string): string {
  if (cronFields(expression)) return ""
  return `“${expression}” is not a cron line — five fields: minute hour day month weekday`
}

/**
 * The first moment a cron line falls on after `after`. As in cron, a day of the month and a day
 * of the week that are both given mean either of them. Null for a line nobody can read, and for
 * one that never falls — the 31st of February.
 */
export function nextCron(expression: string, after: Date): Date | null {
  const [minutes, hours, days, months, weekdays] = cronFields(expression) ?? []
  if (!minutes || !hours || !days || !months || !weekdays) return null
  const fields = words(expression)
  const either = fields[2] !== "*" && fields[4] !== "*"
  const base = (Math.floor(wallOf(after) / MINUTE) + 1) * MINUTE
  const times = [...hours].flatMap((hour) => [...minutes].map((minute) => hour * HOUR + minute * MINUTE))
  times.sort((one, other) => one - other)
  // Eight years: a 29th of February is never further.
  for (let day = Math.floor(base / DAY) * DAY, left = 366 * 8; left > 0; day += DAY, left -= 1) {
    const date = new Date(day)
    if (!months.has(date.getUTCMonth() + 1)) continue
    const inWeek = weekdays.has(date.getUTCDay()) || (date.getUTCDay() === 0 && weekdays.has(7))
    const matched = days.has(date.getUTCDate())
    if (!(either ? matched || inWeek : matched && inWeek)) continue
    const time = times.find((one) => day + one >= base)
    if (time !== undefined) return instant(day + time)
  }
  return null
}
