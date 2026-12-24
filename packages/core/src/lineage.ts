/**
 * Which tickets a schedule made — `linked` of `web/lineage.py`.
 *
 * The surest link first: a line kept per occurrence, the execution of its workflow, the ticket
 * its row points at. A ticket born before those lines were kept is known by its title alone —
 * `<name> — <date>`, created within a day of that date. A schedule renamed since loses those,
 * and only those.
 */

import { bare } from "./ids.ts"
import { localStamp } from "./later.ts"
import { parseTimestamp } from "./timestamps.ts"

/** What a schedule writes after its name: the day, and the hour for an hourly one. */
const STAMP = /^ — (\d{4}-\d\d-\d\d)(?: \d\d:\d\d)?$/
const DAY = 24 * 3_600_000

/** The day a moment falls on here, "" for none. */
export function localDay(stamp: string): string {
  const moment = parseTimestamp(stamp, "local")
  return moment ? localStamp(moment).slice(0, 10) : ""
}

function isTitledBy(name: string, title: string, created: string): boolean {
  if (!name || !title.startsWith(name)) return false
  const stamped = STAMP.exec(title.slice(name.length))?.[1] ?? ""
  const day = Date.parse(stamped)
  // The 31st of February is read as a day of March: it is none.
  if (Number.isNaN(day) || !new Date(day).toISOString().startsWith(stamped)) return false
  return Math.abs(Date.parse(localDay(created)) - day) <= DAY
}

interface Titled {
  id: string
  title: string
  created: string
}

/** Those of `tickets` this schedule made: `recorded` are the ids something kept as its own. */
export function madeBySchedule<Ticket extends Titled>(
  name: string,
  tickets: readonly Ticket[],
  recorded: Iterable<string>,
): Ticket[] {
  const known = new Set([...recorded].map((id) => bare(id)))
  return tickets.filter(({ id, title, created }) => known.has(bare(id)) || isTitledBy(name, title, created))
}
