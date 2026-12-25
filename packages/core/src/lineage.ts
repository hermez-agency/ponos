/**
 * Which tickets a schedule made, and what they came to — `web/lineage.py`.
 *
 * The surest link first: a line kept per occurrence, the execution of its workflow, the ticket
 * its row points at. A ticket born before those lines were kept is known by its title alone —
 * `<name> — <date>`, created within a day of that date. A schedule renamed since loses those,
 * and only those; how many there are is said, so that the page tells rebuilt from recorded.
 */

import { daysBetween, isDay, localDay, mondayOf, weeksOf } from "./days.ts"
import { bare } from "./ids.ts"
import { rounded } from "./text.ts"
import { sortableTimestamp } from "./timestamps.ts"

/** What a schedule writes after its name: the day, and the hour for an hourly one. */
const STAMP = /^ — (\d{4}-\d\d-\d\d)(?: \d\d:\d\d)?$/

function isTitledBy(name: string, title: string, created: string): boolean {
  if (!name || !title.startsWith(name)) return false
  const [stamped, born] = [STAMP.exec(title.slice(name.length))?.[1] ?? "", localDay(created)]
  return isDay(stamped) && born !== "" && Math.abs(daysBetween(stamped, born)) <= 1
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

/** A ticket as the schedule's page lists it. */
export interface MadeTicket extends Titled {
  short: string
  public_id: string
  url: string
  status: string
  column: string
  cost: number | null
  duration: number | null
  pull_request: string
}

/** A pass of a schedule: the ticket it made, or why none was. */
export interface Occurrence {
  at: string
  outcome: string
  ticket: string
  title: string
  reason: string
}

export interface ScheduleMade {
  name: string
  tickets: readonly MadeTicket[]
  /** The ids something kept as its own. */
  recorded: Iterable<string>
  /** Its own lines, the latest first. */
  occurrences: readonly Occurrence[]
  /** The tickets of the workflows it launched: its own, without a pass each. */
  launched?: Iterable<string>
}

/** The columns a ticket stops in: one in review or blocked has not said yet how it ends. */
const FINISHED = ["done", "failed", "cancelled"]

const latestFirst = (one: string, other: string) => sortableTimestamp(other).getTime() - sortableTimestamp(one).getTime()
const sum = (values: readonly number[]) => values.reduce((total, one) => total + one, 0)
const average = (values: readonly number[]) => (values.length > 0 ? rounded(sum(values) / values.length, 2) : null)
const known = (values: readonly (number | null)[]) => values.filter((value) => value !== null)

/** What a schedule made, its passes, and the figures over them. */
export function scheduleActivity({ name, tickets, recorded, occurrences, launched = [] }: ScheduleMade) {
  const own = new Set([...recorded, ...launched].map((id) => bare(id)))
  const mine = madeBySchedule(name, tickets, own)
    .map((ticket) => ({ ...ticket, id: bare(ticket.id), linked: own.has(bare(ticket.id)) ? "recorded" : "title" }))
    .toSorted((one, other) => latestFirst(one.created, other.created))
  const columns = new Map(mine.map(({ id, column }) => [id, column]))

  // A ticket with no line of its own was born before the lines were kept: its pass is said
  // from the ticket, and marked as such.
  const told = new Set([...occurrences.map(({ ticket }) => ticket), ...[...launched].map((id) => bare(id))])
  const runs = [
    ...occurrences.map((line) => ({ ...line, column: columns.get(line.ticket) ?? "", inferred: false })),
    ...mine
      .filter(({ id }) => !told.has(id))
      .map(({ id, title, created, column }) => ({ at: created, outcome: "born", ticket: id, title, reason: "", column, inferred: true })),
  ].toSorted((one, other) => latestFirst(one.at, other.at))

  const counted = [...Map.groupBy(mine, ({ column }) => column)].map(([key, held]) => ({ key, count: held.length }))
  const finished = mine.filter(({ column }) => FINISHED.includes(column))
  const costs = known(mine.map(({ cost }) => cost))
  return {
    tickets: mine,
    runs,
    statuses: counted.toSorted((one, other) => (one.key < other.key ? -1 : 1)),
    totals: {
      tickets: mine.length,
      cost: rounded(sum(costs), 2),
      average_cost: average(costs),
      average_duration: average(known(mine.map(({ duration }) => duration))),
      success: finished.length > 0 ? rounded(finished.filter(({ column }) => column === "done").length / finished.length, 4) : null,
    },
    weeks: byWeek(mine),
    // The oldest line kept: before it, only the births were known.
    since: occurrences.at(-1)?.at ?? "",
    matched: mine.filter(({ linked }) => linked === "title").length,
  }
}

/** The tickets by the week they were born in, every week from the first to the last. */
function byWeek(tickets: readonly MadeTicket[]) {
  const born = Map.groupBy(
    tickets.filter(({ created }) => localDay(created)),
    ({ created }) => mondayOf(localDay(created)),
  )
  const weeks = [...born.keys()].toSorted()
  const [first, last] = [weeks[0], weeks.at(-1)]
  if (!first || !last) return []
  return weeksOf(first, last).map((week) => {
    const made = born.get(week) ?? []
    return {
      week,
      tickets: made.length,
      done: made.filter(({ column }) => column === "done").length,
      open: made.filter(({ column }) => !FINISHED.includes(column)).length,
      cost: rounded(sum(made.map(({ cost }) => cost ?? 0)), 2),
    }
  })
}
