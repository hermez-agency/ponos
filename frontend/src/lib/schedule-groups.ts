/* The schedules by the moment they next make a ticket.
 *
 * The page is opened to know what is going to run, and a list in the board's
 * order mixed the hourly with the monthly and the paused with the rest. So the
 * rows are laid out as a day is read: what fires today, what fires before the
 * week is out, what fires later — and the paused apart, folded, since nothing
 * comes of them. Within each, the next one first.
 *
 * A date already behind us is today's: the next pass takes it. A schedule on
 * with no date at all — a cadence nobody picked, a problem — is later, last:
 * it says when nothing.
 *
 * Imports nothing, so that `node --test` reads it as it is.
 */

export type MomentKey = "today" | "week" | "later" | "paused"

export const MOMENTS: readonly MomentKey[] = ["today", "week", "later", "paused"]

/** What a row needs to be placed: whether it is on, and when it next fires. */
export interface Timed {
  id: string
  name: string
  active: boolean
  next: string
}

export interface Group<T> {
  key: MomentKey
  rows: T[]
}

/** The end of the day `now` falls in, and of its week — Sunday night, the week starting on Monday. */
export function bounds(now: Date): { day: number; week: number } {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  const sunday = (7 - now.getDay()) % 7
  const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() + sunday + 1).getTime()
  return { day, week }
}

const instant = (value: string): number => {
  const time = value ? new Date(value).getTime() : Number.NaN
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
}

/** The moment one schedule belongs to. */
export function momentOf(row: Timed, now: Date): MomentKey {
  if (!row.active) return "paused"
  const at = instant(row.next)
  const { day, week } = bounds(now)
  if (at < day) return "today"
  if (at < week) return "week"
  return "later"
}

/** The rows in their groups, in the order above, each group's next first; empty groups left out. */
export function grouped<T extends Timed>(rows: readonly T[], now: Date): Group<T>[] {
  const placed = new Map<MomentKey, T[]>(MOMENTS.map((key) => [key, []]))
  for (const row of rows) placed.get(momentOf(row, now))!.push(row)
  return MOMENTS.map((key) => {
    const kept = [...placed.get(key)!]
    kept.sort((one, other) =>
      key === "paused"
        ? one.name.localeCompare(other.name)
        : instant(one.next) - instant(other.next) || one.name.localeCompare(other.name)
    )
    return { key, rows: kept }
  }).filter((group) => group.rows.length)
}

/** The ids as the list draws them, one after the other: what the panel's previous and next walk. */
export const walked = <T extends Timed>(groups: readonly Group<T>[]): string[] =>
  groups.flatMap((group) => group.rows.map((row) => row.id))

/** The neighbour of `id` in `order`, `step` away; empty at either end, or for an id not in it. */
export function beside(order: readonly string[], id: string, step: 1 | -1): string {
  const at = order.indexOf(id)
  if (at < 0) return ""
  return order[at + step] ?? ""
}
