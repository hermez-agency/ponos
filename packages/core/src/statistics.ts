/**
 * How many tickets came in, how many went out, and when — `web/statistics.py`.
 *
 * The board says where a ticket is, not when it got there. The day one closed is read from
 * the runner's history first, whose line of a merge or of a text delivered is the exact
 * minute; from its last edit otherwise, since nothing moves a ticket once it is done. How
 * many each source dated is handed over, so that a curve built on the second one says so.
 *
 * Days are this machine's: a ticket closed at 23:30 in Paris closed that evening.
 *
 * A project's figures are the same computation over its tickets, and over the lines of those
 * tickets: a line knows its ticket, not the project's name as the board spells it today.
 */

import { classifyBlock, describeBlock, knownBlock } from "./blocks.ts"
import { kindOf } from "./board.ts"
import { dayAfter, dayOf, daysBetween, isDay, localDay, mondayOf, weeksOf } from "./days.ts"
import { bare } from "./ids.ts"
import { Invalid } from "./invalid.ts"
import { modelVersionLabel } from "./models.ts"
import { describeSubtype, subtype, SUBTYPES } from "./subtypes.ts"
import { rounded } from "./text.ts"
import { parseTimestamp } from "./timestamps.ts"

/** The lines that are a ticket reaching « done » without a merge: a session that opened a pull request says "done" too. */
const CLOSING_KINDS = ["document", "delivery"]
/** Where a ticket stops being open. A cancelled one leaves the open ones too, and is not counted closed. */
const CLOSED = ["done", "validated"]
/** How a run that came to a verdict ends. */
const VERDICTS = ["done", "validated", "blocked", "failed"]
/** The failures that are the machine's rather than the session's. */
const CUT = ["worktree.interrupted", "runner.crashed"]
const STOPS = ["blocked", "failed"]

/** Up to this many days the tickets created are counted by day; past it, by week. */
const DAILY = 31
/** Two years of points is already more than a screen has pixels for. */
const LONGEST = 731
/** The first day there is, for a ticket closed nobody knows when: before anything is drawn. */
const FIRST_DAY = "0001-01-01"
const LAST_DAY = "9999-12-31"

/** A card of the board, as far as the statistics read it. */
export interface CountedTicket {
  id: string
  column: string
  created?: string
  edited?: string
  project?: string
  type?: string
  subtype?: string
  /** The board's own, in minutes. */
  duration?: unknown
}

/** A line of the runner's history. */
export interface CountedLine {
  id: string
  at: string
  status?: string
  kind?: string
  merged?: unknown
  cost_usd?: number | null
  seconds?: number | null
  code?: string
  reason?: unknown
}

/** A run of the journal that ended. */
export interface CountedRun {
  ticket: string
  model: string
  started_at: string
  ended_at: string | null
  cost_usd?: number | null
  status: string | null
  code?: string | null
}

export interface Period {
  first: string
  last: string
}

/** The days asked for, the last thirty by default; refused when they make no sense. */
export function statisticsPeriod(start: string, end: string, today: string): Period {
  for (const day of [end, start]) if (day && !isDay(day)) throw new Invalid(`Invalid isoformat string: '${day}'`)
  const last = end || today
  const first = start || dayAfter(last, -29)
  if (first > last) throw new Invalid("the period ends before it starts")
  if (daysBetween(first, last) >= LONGEST) throw new Invalid(`a period is at most ${LONGEST} days`)
  return { first, last }
}

// -- counting ------------------------------------------------------------------

class Tally<Key> extends Map<Key, number> {
  add(key: Key, by = 1): void {
    this.set(key, this.of(key) + by)
  }
  of(key: Key): number {
    return this.get(key) ?? 0
  }
  total(): number {
    return [...this.values()].reduce((sum, one) => sum + one, 0)
  }
  /** The most counted first, those counted alike in the order they came. */
  most(): [Key, number][] {
    return [...this].toSorted(([, one], [, other]) => other - one)
  }
}

const sum = (values: readonly number[]) => values.reduce((total, one) => total + one, 0)

/** Null when nothing says anything, rather than a zero nobody spent. */
function mean(values: readonly number[] | undefined, digits: number): number | null {
  return values && values.length > 0 ? rounded(sum(values) / values.length, digits) : null
}

function median(values: readonly number[] | undefined, digits: number): number | null {
  if (!values || values.length === 0) return null
  const sorted = values.toSorted((one, other) => one - other)
  const middle = Math.floor(sorted.length / 2)
  const [below = 0, above = 0] = [sorted[middle - 1], sorted[middle]]
  return rounded(sorted.length % 2 === 1 ? above : (below + above) / 2, digits)
}

function gather<Key>(into: Map<Key, number[]>, key: Key, value: number): void {
  const held = into.get(key)
  if (held) held.push(value)
  else into.set(key, [value])
}

const within = ({ first, last }: Period, day: string) => day !== "" && first <= day && day <= last

const byText = (one: readonly string[], other: readonly string[]): number => {
  const at = one.findIndex((part, index) => part !== other[index])
  return at < 0 ? 0 : (one[at] ?? "") < (other[at] ?? "") ? -1 : 1
}

/** Its sub-type, "" for none and for one the table does not know. */
const keyOf = (ticket: CountedTicket) => subtype(ticket.subtype ?? "")?.key ?? ""

/** What each line adds to its ticket, by ticket. */
function byTicket(history: readonly CountedLine[], of: (line: CountedLine) => unknown): Tally<string> {
  const added = new Tally<string>()
  for (const line of history) added.add(bare(line.id), Number(of(line)) || 0)
  return added
}

// -- when each ticket closed -----------------------------------------------------

/** When something happened: its moment, NaN for a date nobody can read, and the day it fell on here, "" for that one. */
interface When {
  moment: number
  day: string
}

/** A line with its date read. */
type DatedLine = CountedLine & { when: When }
/** A run with both of its dates read. */
type DatedRun = CountedRun & { started: number; ended: When }

function whenOf(stamp: string | null): When {
  const moment = parseTimestamp(stamp, "local")
  return moment ? { moment: moment.getTime(), day: dayOf(moment) } : { moment: Number.NaN, day: "" }
}

/**
 * Every date of the history and of the journal, read once: each figure asks for them again,
 * and there are tens of thousands. Kept for one computation and no longer, as the day a
 * moment falls on changes with the zone of the machine.
 */
function reading(history: readonly CountedLine[], runs: readonly CountedRun[]) {
  return {
    history: history.map((line): DatedLine => ({ ...line, when: whenOf(line.at) })),
    runs: runs.map((run): DatedRun => ({ ...run, started: parseTimestamp(run.started_at, "local")?.getTime() ?? Number.NaN, ended: whenOf(run.ended_at) })),
  }
}

/** The last day the runner itself moved each ticket to done. */
function closings(history: readonly DatedLine[]): Map<string, string> {
  const closed = new Map<string, string>()
  for (const { id, when, kind = "", merged, status } of history) {
    if (status !== "done" || !(merged || CLOSING_KINDS.includes(kind))) continue
    const [ticket, day] = [bare(id), when.day]
    if (day && ticket && day > (closed.get(ticket) ?? "")) closed.set(ticket, day)
  }
  return closed
}

interface Dated {
  ticket: CountedTicket
  /** "" for a day nobody knows, or that has not come. */
  created: string
  closed: string
  /** The day it was cancelled, "" for one that was not. */
  dropped: string
  /** Which of the two sources said when it closed. */
  by: "history" | "edited" | ""
}

function dated(ticket: CountedTicket, known: ReadonlyMap<string, string>): Dated {
  const { id, column } = ticket
  const [created, edited] = [localDay(ticket.created ?? ""), localDay(ticket.edited ?? "")]
  const left = edited || created || FIRST_DAY
  // A line about a page that was made again since could be older than it.
  const since = (day: string) => (day < created ? created : day)
  const open = { ticket, created, closed: "", dropped: "", by: "" } as const
  if (column === "cancelled") return { ...open, dropped: since(left) }
  if (!CLOSED.includes(column)) return open
  const told = column === "done" ? known.get(bare(id)) : undefined
  return { ...open, closed: since(told ?? left), by: told ? "history" : "edited" }
}

// -- the page ----------------------------------------------------------------------

export interface Figured {
  tickets: readonly CountedTicket[]
  /** The runner's lines, oldest first. */
  history: readonly CountedLine[]
  /** The journal's runs, oldest first. */
  runs?: readonly CountedRun[]
  /** Only what is this project's: its name, "" for the tickets that have none. */
  project?: string | undefined
}

function ofProject({ tickets, history, runs = [], project }: Figured) {
  if (project === undefined) return { tickets, history, runs }
  const own = tickets.filter((ticket) => (ticket.project ?? "") === project)
  const ids = new Set(own.map(({ id }) => bare(id)))
  return {
    tickets: own,
    history: history.filter(({ id }) => ids.has(bare(id))),
    runs: runs.filter(({ ticket }) => ids.has(bare(ticket))),
  }
}

/**
 * The cards, the curves and the breakdowns of one period. A ticket is open on a day when it
 * was created by the end of it and not closed yet, blocked ones included: they are still
 * somebody's to deal with. What a cancelled one cost stays in the spending: it is money gone.
 */
export function statistics(counted: Figured, period: Period) {
  const { first, last } = period
  const { tickets, ...undated } = ofProject(counted)
  const { history, runs } = reading(undated.history, undated.runs)
  const known = closings(history)
  const all = [...new Map(tickets.map((ticket) => [ticket.id, dated(ticket, known)])).values()]

  const [createdOn, closedOn, droppedOn, spentOn] = [new Tally<string>(), new Tally<string>(), new Tally<string>(), new Tally<string>()]
  for (const { created, closed, dropped } of all) {
    if (created) createdOn.add(created)
    if (closed) closedOn.add(closed)
    if (dropped) droppedOn.add(dropped)
  }
  for (const { when, cost_usd } of history) spentOn.add(when.day, cost_usd ?? 0)

  // The curve starts from the board as it stood the evening before, not from zero.
  const eve = dayAfter(first, -1)
  let open = all.filter(({ created, closed, dropped }) => created <= eve && (closed || dropped || LAST_DAY) > eve).length
  let spent = 0
  const days: { day: string; created: number; closed: number; open: number; cost: number }[] = []
  for (let day = first; day <= last; day = dayAfter(day)) {
    open += createdOn.of(day) - closedOn.of(day) - droppedOn.of(day)
    spent += spentOn.of(day)
    days.push({ day, created: createdOn.of(day), closed: closedOn.of(day), open, cost: rounded(spent, 2) })
  }

  // All a ticket cost, its sessions from before the period included.
  const [costs, seconds] = [byTicket(history, (line) => line.cost_usd), byTicket(history, (line) => line.seconds)]
  const shut = all.filter(({ closed }) => within(period, closed))
  const born = all.filter(({ created }) => within(period, created))
  const [statuses, projects] = [new Tally<string>(), new Tally<string>()]
  for (const { ticket } of born) {
    statuses.add(ticket.column || "draft")
    projects.add(ticket.project ?? "")
  }
  return {
    from: first,
    to: last,
    totals: {
      open: days.at(-1)?.open ?? 0,
      closed: sum(days.map(({ closed }) => closed)),
      created: sum(days.map(({ created }) => created)),
      cost: days.at(-1)?.cost ?? 0,
    },
    days,
    statuses: statuses.most().map(([key, count]) => ({ key, count })),
    projects: projects.most().map(([name, count]) => ({ name, count })),
    dated: {
      history: all.filter(({ by }) => by === "history").length,
      edited: all.filter(({ by }) => by === "edited").length,
    },
    average: mean(shut.map(({ ticket }) => costs.of(bare(ticket.id))), 2),
    blocks: stopped(history, period),
    subtypes: bySubtype(shut, { costs, seconds }, period),
    versions: byVersion(runs, history, period),
    made: madeOf(all, period),
  }
}

/**
 * The tickets created, as cells the page filters by type and project on the spot, and the
 * same cells for the period of the same length before, which its trend is measured against.
 * A ticket nobody gave a sub-type yet is counted with none, or a board half sorted would
 * look all features.
 */
function madeOf(all: readonly Dated[], { first, last }: Period) {
  const length = daysBetween(first, last) + 1
  const weekly = length > DAILY
  const bucketOf = (day: string) => (weekly ? mondayOf(day) : day)
  const buckets: string[] = []
  for (let day = bucketOf(first); day <= last; day = dayAfter(day, weekly ? 7 : 1)) buckets.push(day)
  const [now, before] = [new Tally<string>(), new Tally<string>()]
  for (const { ticket, created: day } of all) {
    if (!day) continue
    const cell = [kindOf(ticket.type), keyOf(ticket), ticket.project ?? ""]
    if (within({ first, last }, day)) now.add(JSON.stringify([bucketOf(day), ...cell]))
    else if (day >= dayAfter(first, -length) && day < first) before.add(JSON.stringify(cell))
  }
  const sorted = (cells: Tally<string>) => {
    return [...cells].map(([key, count]) => ({ key: JSON.parse(key) as string[], count })).toSorted((one, other) => byText(one.key, other.key))
  }
  return {
    unit: weekly ? "week" : "day",
    buckets,
    cells: sorted(now).map(({ key: [bucket = "", kind = "", named = "", project = ""], count }) => ({ bucket, kind, subtype: named, project, count })),
    before: sorted(before).map(({ key: [kind = "", named = "", project = ""], count }) => ({ kind, subtype: named, project, count })),
  }
}

/** Something counted by week, every week the period touches there: an empty one is what the chart is for. */
function byWeek({ first, last }: Period) {
  const weeks = new Map(weeksOf(first, last).map((week) => [week, new Tally<string>()]))
  const total = new Tally<string>()
  return {
    total,
    add: (day: string, key: string) => {
      weeks.get(mondayOf(day))?.add(key)
      total.add(key)
    },
    shown: () => [...weeks].map(([week, counts]) => ({ week, counts: Object.fromEntries(counts) })),
  }
}

/** The tickets closed, by sub-type: a ticket lasted its sessions, or what its card says when no line kept them. */
function bySubtype(shut: readonly Dated[], { costs, seconds }: Record<"costs" | "seconds", Tally<string>>, period: Period) {
  const { add, shown, total } = byWeek(period)
  const [cost, duration] = [new Map<string, number[]>(), new Map<string, number[]>()]
  for (const { ticket, closed } of shut) {
    const [id, key] = [bare(ticket.id), keyOf(ticket)]
    if (!key) continue
    add(closed, key)
    if (costs.of(id)) gather(cost, key, costs.of(id))
    const minutes = seconds.of(id) / 60 || Number(ticket.duration) || 0
    if (minutes) gather(duration, key, minutes)
  }
  return {
    total: total.total(),
    weeks: shown(),
    subtypes: SUBTYPES.filter((key) => total.of(key)).map((key) => {
      return { ...describeSubtype(key), count: total.of(key), cost: mean(cost.get(key), 2), duration: mean(duration.get(key), 1) }
    }),
  }
}

/** The stops, by cause. A line from before the codes is read back from its sentence. */
function stopped(history: readonly DatedLine[], period: Period) {
  const { add, shown, total } = byWeek(period)
  for (const { when, status = "", code, reason } of history) {
    if (!STOPS.includes(status) || !within(period, when.day)) continue
    add(when.day, knownBlock(code) || classifyBlock(typeof reason === "string" ? reason : ""))
  }
  return {
    total: total.total(),
    weeks: shown(),
    causes: total.most().map(([code, count]) => ({ ...describeBlock(code), count })),
  }
}

/**
 * The runs that came to a verdict, by ticket, oldest first. One the journal says was cut may
 * be of a ticket still being delivered then: it takes the outcome the history wrote of a
 * session of that ticket, after the run's last step and before the next run.
 */
function judged(runs: readonly DatedRun[], history: readonly DatedLine[]): (DatedRun & { status: string })[][] {
  const outcomes = Map.groupBy(
    history.filter(({ when, seconds }) => typeof seconds === "number" && !Number.isNaN(when.moment)),
    ({ id }) => bare(id),
  )
  return [...Map.groupBy(runs, ({ ticket }) => ticket)].map(([ticket, passes]) =>
    passes.flatMap((run, index) => {
      let { status } = run
      if (CUT.includes(run.code ?? "")) {
        const [ended, until] = [run.ended.moment, passes[index + 1]?.started ?? Number.NaN]
        const line = outcomes.get(bare(ticket))?.find(({ when: { moment } }) => ended <= moment && !(moment > until))
        status = line?.status ?? ""
      }
      return status && VERDICTS.includes(status) ? [{ ...run, status }] : []
    }),
  )
}

/**
 * The runs ended in the period by the version they ran on, the most used first: medians, as a
 * handful of long sessions would drag a mean. `retaken` and `blocked` are the tickets where a
 * run of that version was followed by another, or ended blocked or failed. A run whose model
 * nobody recorded is a row of its own.
 */
function byVersion(runs: readonly DatedRun[], history: readonly DatedLine[], period: Period) {
  const versions = new Map<string, { runs: number; costs: number[]; minutes: number[]; tickets: Set<string>; retaken: Set<string>; blocked: Set<string> }>()
  for (const passes of judged(runs, history)) {
    for (const [index, { ticket, model, status, started, ended, cost_usd }] of passes.entries()) {
      if (!within(period, ended.day)) continue
      const version = modelVersionLabel(model)
      const row = versions.get(version) ?? { runs: 0, costs: [], minutes: [], tickets: new Set(), retaken: new Set(), blocked: new Set() }
      versions.set(version, row)
      row.runs += 1
      row.tickets.add(ticket)
      if (index < passes.length - 1) row.retaken.add(ticket)
      if (STOPS.includes(status)) row.blocked.add(ticket)
      if (typeof cost_usd === "number") row.costs.push(cost_usd)
      const lasted = ended.moment - started
      if (!Number.isNaN(lasted)) row.minutes.push(Math.max(lasted, 0) / 60_000)
    }
  }
  return [...versions]
    .toSorted(([one, { runs: its }], [other, { runs: theirs }]) => theirs - its || byText([one], [other]))
    .map(([version, { costs, minutes, tickets, retaken, blocked, runs: count }]) => ({
      version,
      runs: count,
      cost: median(costs, 2),
      duration: median(minutes, 1),
      tickets: tickets.size,
      retaken: retaken.size,
      blocked: blocked.size,
    }))
}
