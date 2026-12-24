/**
 * Reading an ISO timestamp, and what one without an offset means — `timestamps.py`.
 *
 * The board always writes its offset; a person typing `2026-09-14T09:12` does not.
 * What such an hour is, is said once, by the caller, and by name:
 *
 * - `"local"` for what a person writes: a bare date is the start of that day *here*;
 * - `"utc"` for what the runner and the board write, which only ever lacks an offset
 *   when an older version stored it that way — and it was UTC then;
 * - `{ zone }`, for a reader that counts in another zone than the machine's.
 *
 * Not `Date.parse`: it takes « 2026-9-14 », « 14 Sept 2026 » and much else, reads a
 * bare date in UTC and a bare hour here, and refuses the forms without separators
 * Python writes and reads. A value that cannot be read is null, never an exception:
 * a broken date in one row must not stop a pass.
 */

import { z } from "zod"

/** What an hour with no offset is an hour of; `zone` is an IANA name. */
export type Naive = "utc" | "local" | { zone: string }

/** A moment as the board keeps it: an ISO timestamp this module reads. */
export const Timestamp = z.string().refine((stamp) => parseTimestamp(stamp) !== null, {
  error: "not an ISO timestamp",
})

/**
 * The oldest moment there is, comparable with any other: where a reader that sorts
 * needs a place for a value it could not read.
 */
export const NEVER: Date = new Date(-62_135_596_800_000)

const DATE = String.raw`(?<y>\d{4})-(?<m>\d\d)-(?<d>\d\d)|(?<y2>\d{4})(?<m2>\d\d)(?<d2>\d\d)|(?<wy>\d{4})-W(?<w>\d\d)(?:-(?<wd>\d))?|(?<wy2>\d{4})W(?<w2>\d\d)(?<wd2>\d)?`
const TIME = String.raw`(?<h>\d\d)(?::(?<min>\d\d)(?::(?<s>\d\d)(?:[.,](?<f>\d+))?)?)?|(?<h2>\d\d)(?<min2>\d\d)(?:(?<s2>\d\d)(?:[.,](?<f2>\d+))?)?`
const OFFSET = String.raw`Z|(?<sign>[+-])(?:(?<oh>\d\d)(?::(?<om>\d\d)(?::(?<os>\d\d)(?:[.,]\d+)?)?)?|(?<oh2>\d\d)(?<om2>\d\d)(?<os2>\d\d)?)`
const STAMP = new RegExp(`^(?:${DATE})(?:[^](?:${TIME})(?<offset>${OFFSET})?)?$`, "u")

const DAY = 86_400_000

/** Midnight UTC of a day of the calendar, or null for one it does not have. */
function day(year: number, month: number, date: number): number | null {
  const moment = new Date(0)
  moment.setUTCFullYear(year, month - 1, date)
  const real = year >= 1 && moment.getUTCMonth() === month - 1 && moment.getUTCDate() === date
  return real ? moment.getTime() : null
}

/** Midnight UTC of a day named by its week, Monday being 1. */
function weekday(year: number, week: number, date: number): number | null {
  const fourth = day(year, 1, 4)
  const next = day(year + 1, 1, 4)
  if (fourth === null || next === null || date < 1 || date > 7 || week < 1) return null
  const monday = (of: number) => of - ((new Date(of).getUTCDay() + 6) % 7) * DAY
  const start = monday(fourth) + (week - 1) * 7 * DAY
  return start < monday(next) ? start + (date - 1) * DAY : null
}

const FORMATS = new Map<string, Intl.DateTimeFormat>()

/** How far ahead of UTC a zone is at a moment, in milliseconds. */
function ahead(zone: string, moment: number): number {
  let format = FORMATS.get(zone)
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      calendar: "gregory",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
    FORMATS.set(zone, format)
  }
  const part: Record<string, number> = {}
  for (const { type, value } of format.formatToParts(moment)) part[type] = Number(value)
  const wall = Date.UTC(
    part["year"] ?? 0,
    (part["month"] ?? 1) - 1,
    part["day"],
    part["hour"],
    part["minute"],
    part["second"],
  )
  return wall - Math.floor(moment / 1000) * 1000
}

/**
 * The moment a wall clock of that zone showed this hour. The night the hour comes
 * twice it is the first of the two, and an hour skipped is counted from before the
 * jump — what Python and `Date` both answer.
 */
function inZone(wall: number, zone: string): number {
  const before = ahead(zone, wall - DAY)
  const after = ahead(zone, wall + DAY)
  for (const offset of [before, after]) {
    if (ahead(zone, wall - offset) === offset) return wall - offset
  }
  return wall - before
}

function here(wall: number): number {
  const read = new Date(wall)
  const moment = new Date(2000, 0, 1)
  moment.setFullYear(read.getUTCFullYear(), read.getUTCMonth(), read.getUTCDate())
  moment.setHours(
    read.getUTCHours(),
    read.getUTCMinutes(),
    read.getUTCSeconds(),
    read.getUTCMilliseconds(),
  )
  return moment.getTime()
}

/** An ISO timestamp as a moment, or null for an empty or broken one. */
export function parseTimestamp(stamp: unknown, naive: Naive = "utc"): Date | null {
  const found = STAMP.exec(String(stamp ?? ""))?.groups
  if (!found) return null
  const number = (...names: string[]) => {
    for (const name of names) if (found[name] !== undefined) return Number(found[name])
    return 0
  }
  const date =
    found["wy"] !== undefined || found["wy2"] !== undefined
      ? weekday(number("wy", "wy2"), number("w", "w2"), number("wd", "wd2") || 1)
      : day(number("y", "y2"), number("m", "m2"), number("d", "d2"))
  const [hour, minute, second] = [number("h", "h2"), number("min", "min2"), number("s", "s2")]
  if (date === null || hour > 23 || minute > 59 || second > 59) return null
  const fraction = Number((found["f"] ?? found["f2"] ?? "").padEnd(3, "0").slice(0, 3))
  const wall = date + ((hour * 60 + minute) * 60 + second) * 1000 + fraction

  if (found["offset"] !== undefined) {
    const [hours, minutes, seconds] = [number("oh", "oh2"), number("om", "om2"), number("os", "os2")]
    if (hours > 23 || minutes > 59 || seconds > 59) return null
    const offset = ((hours * 60 + minutes) * 60 + seconds) * 1000
    return new Date(wall - (found["sign"] === "-" ? -offset : offset))
  }
  if (naive === "utc") return new Date(wall)
  return new Date(naive === "local" ? here(wall) : inZone(wall, naive.zone))
}

/** The same, for a reader that sorts or compares: a broken one is the oldest there is. */
export function sortableTimestamp(stamp: unknown, naive: Naive = "utc"): Date {
  return parseTimestamp(stamp, naive) ?? NEVER
}
