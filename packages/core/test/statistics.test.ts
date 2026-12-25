/** `test_web_statistics.py`, the figures: what came in, what went out, and when. */

import { afterEach, expect, test, vi } from "vitest"

import { type CountedLine, type CountedRun, type CountedTicket, localDay, statistics, statisticsPeriod } from "../src/index.ts"

afterEach(() => vi.unstubAllEnvs())

const stamp = (day: string, time = "09:00") => `2026-${day}T${time}:00.000Z`
const period = (first: string, last: string) => ({ first: `2026-${first}`, last: `2026-${last}` })

function card(id: string, column: string, created: string, more: Partial<CountedTicket> = {}): CountedTicket {
  return { id, column, created: stamp(created), edited: "", project: "", ...more }
}

const line = (id: string, day: string, more: Partial<CountedLine> = {}): CountedLine => {
  return { id, at: `2026-${day}T12:00:00+00:00`, status: "done", ...more }
}

const counts = (rows: { key?: string; name?: string; count: number }[]) => {
  return Object.fromEntries(rows.map(({ key, name, count }) => [key ?? name, count]))
}

test("a closing is dated by the runner before the last edit", () => {
  const history = [
    // A session that opened a pull request says "done" too: it closes nothing.
    line("a", "09-02"),
    line("a", "09-05", { merged: "u" }),
    line("b", "09-06", { kind: "document" }),
    line("c", "09-07"),
  ]
  const tickets = [
    card("a", "done", "09-01", { edited: stamp("09-20") }),
    card("b", "done", "09-01", { edited: stamp("09-06", "10:01") }),
    card("c", "done", "09-01", { edited: stamp("09-08") }),
  ]
  const { days, dated } = statistics({ tickets, history }, period("09-01", "09-10"))
  expect(days.filter(({ closed }) => closed).map(({ day, closed }) => [day, closed])).toEqual([
    ["2026-09-05", 1],
    ["2026-09-06", 1],
    ["2026-09-08", 1],
  ])
  expect(dated).toEqual({ history: 2, edited: 1 })
})

test("the open curve starts from the board as it stood, and ends on it", () => {
  const tickets = [
    card("old", "blocked", "07-01", { project: "Opoil" }),
    card("gone", "done", "07-01", { edited: stamp("09-03") }),
    card("quick", "done", "09-02", { edited: stamp("09-02", "18:00") }),
    card("new", "ready", "09-04", { project: "Opoil" }),
    card("failed", "failed", "09-04", { project: "ponos" }),
  ]
  const history = [
    line("old", "08-01", { status: "blocked", cost_usd: 9 }),
    line("quick", "09-02", { cost_usd: 1.5 }),
    line("new", "09-04", { status: "blocked", cost_usd: 0.25 }),
  ]
  const { days, totals, projects, statuses } = statistics({ tickets, history }, period("09-01", "09-05"))
  expect(days.map(({ open }) => open)).toEqual([2, 2, 1, 3, 3])
  expect(days.map(({ cost }) => cost)).toEqual([0, 1.5, 1.5, 1.75, 1.75])
  expect(totals).toEqual({ open: 3, closed: 2, created: 3, cost: 1.75 })
  expect(counts(projects)).toEqual({ "": 1, Opoil: 1, ponos: 1 })
  expect(counts(statuses)).toEqual({ done: 1, ready: 1, failed: 1 })
})

test("a cancelled ticket is neither closed nor open, and keeps its cost", () => {
  const tickets = [card("kept", "ready", "09-01"), card("dropped", "cancelled", "09-01", { edited: stamp("09-03") })]
  const history = [line("dropped", "09-02", { status: "blocked", cost_usd: 2 })]
  const { days, totals, average } = statistics({ tickets, history }, period("09-01", "09-04"))
  expect(days.map(({ open }) => open)).toEqual([2, 2, 1, 1])
  expect(totals).toEqual({ open: 1, closed: 0, created: 2, cost: 2 })
  expect(average).toBeNull()
})

test("what is open on the last day is every card but done, validated and cancelled", () => {
  const columns = ["draft", "ready", "running", "blocked", "review", "validated", "done", "cancelled"]
  const tickets = columns.map((column) => card(column, column, "09-01", { edited: stamp("09-03") }))
  const { days } = statistics({ tickets, history: [] }, period("09-01", "09-04"))
  expect(days.map(({ open }) => open)).toEqual([8, 8, 5, 5])
  expect(days.map(({ closed }) => closed)).toEqual([0, 0, 2, 0])
})

const made = (id: string, created: string, type: string, subtype: string, project: string) => {
  return card(id, "ready", created, { type, subtype, project })
}

test("the tickets created are handed by type, sub-type and project", () => {
  const tickets = [
    made("a", "09-08", "Code", "bug", "Opoil"),
    made("b", "09-08", "Code", "bug", "Opoil"),
    made("c", "09-09", "Code", "feature", "ponos"),
    made("d", "09-09", "Code", "", "ponos"),
    made("e", "09-10", "Writing", "", "ponos"),
    made("f", "09-10", "Code", "made-up", "ponos"),
    made("g", "09-02", "Code", "feature", "Opoil"),
    made("h", "08-20", "Code", "bug", "Opoil"),
  ]
  const week = statistics({ tickets, history: [] }, period("09-07", "09-13")).made
  expect([week.unit, week.buckets[0], week.buckets.length]).toEqual(["day", "2026-09-07", 7])
  expect(week.cells.map((cell) => Object.values(cell).join(" "))).toEqual([
    "2026-09-08 code bug Opoil 2",
    "2026-09-09 code  ponos 1",
    "2026-09-09 code feature ponos 1",
    "2026-09-10 code  ponos 1",
    "2026-09-10 writing  ponos 1",
  ])
  expect(week.before).toEqual([{ kind: "code", subtype: "feature", project: "Opoil", count: 1 }])

  // Past a month a bucket is a week, named by its Monday.
  const longer = statistics({ tickets, history: [] }, period("08-01", "09-13")).made
  expect([longer.unit, ...longer.buckets.slice(0, 2)]).toEqual(["week", "2026-07-27", "2026-08-03"])
  expect(new Set(longer.cells.map(({ bucket }) => bucket))).toEqual(new Set(["2026-08-17", "2026-08-31", "2026-09-07"]))
})

test("the projects' figures add up to the board's", () => {
  const tickets = [
    card("a", "done", "09-02", { edited: stamp("09-04"), project: "Opoil" }),
    card("b", "ready", "09-03", { project: "Opoil" }),
    card("c", "review", "09-03", { project: "ponos" }),
    card("d", "ready", "09-04"),
  ]
  const history = [
    line("a", "09-02", { kind: "document", cost_usd: 1 }),
    line("b", "09-03", { status: "blocked", cost_usd: 0.5 }),
    line("c", "09-03", { cost_usd: 2 }),
    line("d", "09-04", { status: "blocked", cost_usd: 4 }),
    // A ticket that left the board: in the whole only.
    line("gone", "09-04", { cost_usd: 8 }),
  ]
  const of = (project?: string) => statistics({ tickets, history, project }, period("09-01", "09-10"))
  const [whole, opoil, ponos, none] = [of(), of("Opoil"), of("ponos"), of("")]
  expect(whole.totals).toEqual({ open: 3, closed: 1, created: 4, cost: 15.5 })
  expect(opoil.totals).toEqual({ open: 1, closed: 1, created: 2, cost: 1.5 })
  expect([ponos.totals.cost, none.totals.cost]).toEqual([2, 4])
  expect([opoil.average, ponos.average]).toEqual([1, null])
  expect(opoil.projects.map(({ name }) => name)).toEqual(["Opoil"])
})

test("a day is this machine's day", () => {
  vi.stubEnv("TZ", "Europe/Paris")
  expect(localDay("2026-09-02T22:30:00.000Z")).toBe("2026-09-03")
  vi.stubEnv("TZ", "UTC")
  expect(localDay("2026-09-02T22:30:00.000Z")).toBe("2026-09-02")
  expect(["2026-09-02", "", "hier"].map(localDay)).toEqual(["2026-09-02", "", ""])
})

test("a period is thirty days unless it says otherwise", () => {
  const today = "2026-09-29"
  expect(statisticsPeriod("", "", today)).toEqual({ first: "2026-08-31", last: today })
  expect(statisticsPeriod("2026-09-01", "2026-09-07", today)).toEqual(period("09-01", "09-07"))
  expect(() => statisticsPeriod("2026-09-07", "2026-09-01", today)).toThrow("ends before it starts")
  expect(() => statisticsPeriod("2020-01-01", "2026-01-01", today)).toThrow("at most 731 days")
  expect(() => statisticsPeriod("hier", "", today)).toThrow("Invalid isoformat string: 'hier'")
})

function pass(ticket: string, model: string, day: number, more: Partial<CountedRun> & { minutes?: number } = {}): CountedRun {
  const { minutes = 10, ...said } = more
  const at = (minute: number) => `2026-09-${String(day).padStart(2, "0")}T10:${String(minute).padStart(2, "0")}:00+00:00`
  return { ticket, model, started_at: at(0), ended_at: at(minutes), cost_usd: 1, status: "done", code: "", ...said }
}

const versions = (runs: CountedRun[], history: CountedLine[] = [], tickets: CountedTicket[] = [], project?: string) => {
  return statistics({ tickets, history, runs, project }, period("09-01", "09-10")).versions
}

test("the runs are compared version by version", () => {
  const runs = [
    pass("a", "claude-opus-5-5", 1, { status: "blocked", code: "session.question" }),
    // Cut by the runner: no verdict, and no retake of the run before.
    pass("b", "claude-opus-5-5", 2, { minutes: 20, cost_usd: 2 }),
    pass("b", "claude-opus-5-5", 3, { status: "failed", code: "worktree.interrupted" }),
    pass("a", "claude-opus-5-6", 4, { minutes: 30, cost_usd: 9 }),
    pass("c", "claude-opus-5-5", 4, { minutes: 50, cost_usd: null }),
    pass("d", "anthropic/claude-opus-4", 4),
    pass("e", "", 4),
    pass("f", "opus", 4, { status: "waiting" }),
    // Ended after the period: not counted, but it did take `c` up again.
    pass("c", "claude-opus-5-6", 20),
  ]
  const rows = versions(runs)
  expect(rows.map(({ version }) => version)).toEqual(["Opus 5.5", "", "Opus 5.6", "anthropic/claude-opus-4"])
  expect(rows[0]).toEqual({ version: "Opus 5.5", runs: 3, cost: 1.5, duration: 20, tickets: 3, retaken: 2, blocked: 1 })
  expect(rows[2]).toMatchObject({ retaken: 0, blocked: 0 })

  const cards = [card("a", "done", "09-01", { project: "Ponos" }), card("b", "done", "09-01")]
  expect(versions(runs, [], cards, "Ponos").map(({ version, runs: count }) => [version, count])).toEqual([
    ["Opus 5.5", 1],
    ["Opus 5.6", 1],
  ])
})

test("a run closed as cut takes the outcome the history wrote", () => {
  const cut = { status: "failed", code: "worktree.interrupted" }
  const runs = [pass("a", "claude-opus-5-6", 1, cut), pass("b", "claude-opus-5-6", 2, cut)]
  // A merge is no session's outcome: `b` was cut for good.
  const history = [line("a", "09-01", { seconds: 600 }), line("b", "09-02", { seconds: null })]
  expect(versions(runs, history)).toMatchObject([{ runs: 1, tickets: 1, blocked: 0 }])
})

test("the stops are counted by cause and by week, the empty ones there, an old line read from its sentence", () => {
  const history = [
    line("a", "09-02", { status: "blocked", code: "merge.refused" }),
    line("b", "09-16", { status: "failed", reason: "billing of the account" }),
    line("c", "09-16"),
    line("d", "10-16", { status: "blocked", code: "merge.refused" }),
  ]
  const { blocks } = statistics({ tickets: [], history }, period("09-01", "09-20"))
  expect(blocks.weeks).toEqual([
    { week: "2026-08-31", counts: { "merge.refused": 1 } },
    { week: "2026-09-07", counts: {} },
    { week: "2026-09-14", counts: { "ci.billing": 1 } },
  ])
  expect(blocks.total).toBe(2)
  expect(blocks.causes).toMatchObject([{ code: "merge.refused", count: 1 }, { code: "ci.billing", count: 1 }])
})

test("a sub-type's averages are over the tickets that say something", () => {
  const bug = { subtype: "bug", edited: stamp("09-04") }
  const tickets = [
    card("a", "done", "09-01", bug),
    card("b", "done", "09-01", { ...bug, duration: 20 }),
    card("c", "done", "09-01", bug),
    card("d", "done", "09-01", { ...bug, subtype: "made-up" }),
  ]
  const history = [line("a", "08-02", { cost_usd: 1, seconds: 600 }), line("a", "09-02", { cost_usd: 2, seconds: 0 })]
  const { subtypes } = statistics({ tickets, history }, period("09-01", "09-06"))
  expect(subtypes.total).toBe(3)
  expect(subtypes.subtypes).toMatchObject([{ key: "bug", count: 3, cost: 3, duration: 15 }])
})
