import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { INVOICE_COLUMNS, invoiceCsv, invoiceRows, invoiceWindow, monthSpan } from "../src/index.ts"

beforeEach(() => void vi.stubEnv("TZ", "UTC"))
afterEach(() => void vi.unstubAllEnvs())

const line = (id: string, at: string, cost_usd: number, more = {}) => ({
  id,
  at,
  cost_usd,
  ticket: `Ticket ${id}`,
  status: "done",
  project: "Opoil",
  seconds: 90.5,
  ...more,
})
const card = (id: string, project: string, subtype = "") => ({ id, project, type: "Code", subtype, url: `https://n/${id}` })

const HISTORY = [
  line("b2", "2026-10-31T12:00:00+00:00", 2, { pull_request: "https://x/pull/7" }),
  line("a1", "2026-10-03T10:00:00+00:00", 1.234, { ticket: "Réparer l’été, « vite »", session: "s" }),
  line("a1", "2026-10-04T10:00:00+00:00", 0.5, { status: "blocked" }),
  line("a1", "2026-09-30T12:00:00+00:00", 9),
  line("c3", "2026-10-10T12:00:00+00:00", 4, { project: "Leadz" }),
  line("z9", "2026-10-11T12:00:00+00:00", 8),
]

test("a project's month has a row a session, of the tickets that are its own now", () => {
  const cards = [card("a1", "Opoil", "bug"), card("b2", "Opoil"), card("c3", "Leadz")]
  const rows = invoiceRows(HISTORY, { ...monthSpan("2026-10"), cards, project: "opoil", models: new Map([["s", "opus"]]) })
  expect(rows).toEqual([
    ["2026-10-03 10:00", "Réparer l’été, « vite »", "https://n/a1", "Code", "bug", "opus", "done", "90", "1.2340", ""],
    ["2026-10-04 10:00", "Ticket a1", "https://n/a1", "Code", "bug", "", "blocked", "90", "0.5000", ""],
    ["2026-10-31 12:00", "Ticket b2", "https://n/b2", "Code", "", "", "done", "90", "2.0000", "https://x/pull/7"],
  ])
})

test("without a board the name on the line selects, and the link is the console's or the scheme's", () => {
  const month = monthSpan("2026-10")
  expect(invoiceRows(HISTORY, { ...month, project: "LEADZ", console: "http://127.0.0.1:8787/" }).map((row) => row[2])).toEqual([
    "http://127.0.0.1:8787/tickets/c3",
  ])
  const all = invoiceRows(HISTORY, month)
  expect([all.length, all[0]?.[2]]).toEqual([5, "ponos://ticket/a1"])
})

test("the days asked of the history have one to spare, whatever the zone", () => {
  expect(invoiceWindow(monthSpan("2026-02"))).toEqual(["2026-01-31T00:00:00+00:00", "2026-03-02T00:00:00+00:00"])
})

test("a cell is quoted when it must be", () => {
  expect(invoiceCsv([["a, b", 'said "yes"', "plain"]])).toBe(`${INVOICE_COLUMNS.join(",")}\r\n"a, b","said ""yes""",plain\r\n`)
})

test.each(["2026", "2026-13", "octobre"])("%s is not a month", (month) => {
  expect(() => monthSpan(month)).toThrow("a month is written 2026-10")
})
