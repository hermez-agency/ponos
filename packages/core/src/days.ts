/**
 * Days as they are written, `2026-10-01`: they compare as text, and counting from one to
 * another has nothing to do with a zone. A moment falls on a day of this machine's.
 */

import { localStamp } from "./later.ts"
import { parseTimestamp } from "./timestamps.ts"

const DAY = 24 * 3_600_000

/** The day a moment falls on here, "" for none. */
export function localDay(stamp: string): string {
  const moment = parseTimestamp(stamp, "local")
  return moment ? dayOf(moment) : ""
}

/** The same, of a moment already read. */
export function dayOf(moment: Date): string {
  return localStamp(moment).slice(0, 10)
}

/** Whether this is a day of the calendar: the 31st of February is none. */
export function isDay(text: string): boolean {
  return /^\d{4}-\d\d-\d\d$/.test(text) && parseTimestamp(text) !== null
}

export function dayAfter(day: string, by = 1): string {
  return new Date(Date.parse(day) + by * DAY).toISOString().slice(0, 10)
}

/** How many days from one to the other. */
export function daysBetween(first: string, last: string): number {
  return Math.round((Date.parse(last) - Date.parse(first)) / DAY)
}

/** The Monday of its week. */
export function mondayOf(day: string): string {
  return dayAfter(day, -((new Date(day).getUTCDay() + 6) % 7))
}

/** The Mondays of every week those days touch. */
export function weeksOf(first: string, last: string): string[] {
  const weeks: string[] = []
  for (let monday = mondayOf(first); monday <= last; monday = dayAfter(monday, 7)) weeks.push(monday)
  return weeks
}
