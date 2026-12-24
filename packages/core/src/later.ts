/**
 * When a ticket is to run: a moment as somebody types it, and whether it may hold a ticket —
 * `later.py`.
 *
 * The console sends an ISO date with its offset; a person types « demain 9h ». The few shapes
 * people say are read here, once, and anything else is refused with what *is* understood
 * rather than guessed at: a date misread is a ticket that runs a day early, or never.
 *
 * Every hour said without an offset is one of this machine's, which is where the ticket is
 * held. A moment already past is refused: on a ready ticket it would mean « now », and a day
 * typed wrong would start the work without anybody noticing. The one way back to « now » is
 * the empty value, which removes the date.
 */

import { Invalid } from "./invalid.ts"
import { flat, trim } from "./text.ts"
import { parseTimestamp } from "./timestamps.ts"

/** The hour a day said alone starts at: « demain » is tomorrow morning, not midnight. */
const MORNING = [9, 0] as const

const CLOCK = /^(\d{1,2})\s*(?:[:h]\s*(\d{2})?)?$/
const OFFSET = /^\+\s*(\d+)\s*(min|m|h|d|j|w)$/
const MINUTES: Readonly<Record<string, number>> = { m: 1, min: 1, h: 60, d: 1440, j: 1440, w: 10_080 }

const DAYS = new Map([
  ["today", 0],
  ["aujourd'hui", 0],
  ["aujourdhui", 0],
  ["tomorrow", 1],
  ["demain", 1],
  ["après-demain", 2],
  ["apres-demain", 2],
  ["après demain", 2],
  ["apres demain", 2],
])
/** From Sunday, as `Date.getDay` counts them. */
const WEEKDAYS = [
  ["sunday", "dimanche"],
  ["monday", "lundi"],
  ["tuesday", "mardi"],
  ["wednesday", "mercredi"],
  ["thursday", "jeudi"],
  ["friday", "vendredi"],
  ["saturday", "samedi"],
]

export const LATER_FORMS = '"2026-11-21 09:00", "demain 9h", "tomorrow 14:30", "lundi 9h", "+2h", "+2d"'

function clockOf(text: string): readonly [number, number] | null {
  const found = CLOCK.exec(trim(text))
  if (!found) return null
  const [hour, minute] = [Number(found[1]), Number(found[2] ?? 0)]
  return hour < 24 && minute < 60 ? [hour, minute] : null
}

/** So many days after the day of `now`, at that hour here. */
function at(now: Date, days: number, [hour, minute]: readonly [number, number]): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, minute)
}

/** How many days away the day a word names is: « lundi » is the next one, never today. */
function daysAhead(text: string, now: Date): number | null {
  const word = trim(text).replace(/^next /, "").replace(/ prochain$/, "")
  const known = DAYS.get(word)
  if (known !== undefined) return known
  const index = WEEKDAYS.findIndex((names) => names.includes(word))
  return index < 0 ? null : (index - now.getDay() + 7) % 7 || 7
}

/**
 * The moment `text` names, or null when it names none: ISO first, then « +2h » from now, a
 * day with an hour or without one, an hour alone — today or, once it has passed, tomorrow.
 */
export function parseLater(text: string, now = new Date()): Date | null {
  const given = flat(text)
  const moment = given ? parseTimestamp(given, "local") : null
  if (!given || moment) return moment
  const lowered = given.toLowerCase()
  const offset = OFFSET.exec(lowered)
  if (offset) {
    const ahead = new Date(now.getTime() + Number(offset[1]) * (MINUTES[offset[2] ?? ""] ?? 0) * 60_000)
    ahead.setSeconds(0, 0)
    return Number.isNaN(ahead.getTime()) ? null : ahead
  }
  const alone = clockOf(lowered)
  if (alone) {
    const today = at(now, 0, alone)
    return today > now ? today : at(now, 1, alone)
  }
  const parts = lowered.replaceAll(" à ", " ").replaceAll(" at ", " ").split(" ")
  // The day is what comes before the hour, if the last word is one.
  const clock = parts.length > 1 ? clockOf(parts.at(-1) ?? "") : null
  const days = daysAhead((clock ? parts.slice(0, -1) : parts).join(" "), now)
  return days === null ? null : at(now, days, clock ?? MORNING)
}

const two = (value: number) => String(value).padStart(2, "0")

/** A moment written with an offset, in minutes: this machine's when none is said. */
export function localStamp(moment: Date, to: "minutes" | "seconds" = "seconds", offset = -moment.getTimezoneOffset()): string {
  const wall = new Date(moment.getTime() + offset * 60_000).toISOString().slice(0, to === "minutes" ? 16 : 19)
  const away = Math.abs(offset)
  return `${wall}${offset < 0 ? "-" : "+"}${two(Math.trunc(away / 60))}:${two(away % 60)}`
}

/** The offset an ISO date was written with, kept as it was said. */
function offsetSaid(text: string): number | undefined {
  const found = /[T ].*?(?:(Z)|([+-])(\d\d):?(\d\d)?)$/i.exec(text)
  if (!found) return undefined
  if (found[1]) return 0
  return (found[2] === "-" ? -1 : 1) * (Number(found[3]) * 60 + Number(found[4] ?? 0))
}

/** A date the board holds, to the minute and under the offset it says; "" for none that can be read. */
export function minuteStamp(value: unknown): string {
  const text = flat(typeof value === "string" ? value : "")
  const moment = parseTimestamp(text, "local")
  return moment ? localStamp(moment, "minutes", offsetSaid(text)) : ""
}

/** The date a ticket is to carry, as the board keeps it; "" to remove it. */
export function writtenLater(value: string, now = new Date()): string {
  const text = trim(value)
  if (!text) return ""
  const moment = parseLater(text, now)
  if (!moment) throw new Invalid(`unreadable date “${text}”: write it like ${LATER_FORMS}`)
  const iso = parseTimestamp(flat(text), "local") !== null
  const written = localStamp(moment, "minutes", iso ? offsetSaid(flat(text)) : undefined)
  if (moment <= now) {
    throw new Invalid(
      `${written} has already passed: choose a later moment, or remove the date to run the ticket now`,
    )
  }
  return written
}
