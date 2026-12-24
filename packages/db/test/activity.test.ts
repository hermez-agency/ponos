/** `test_activity.py`: the journal of activities — order, pages, filters, and no value of the vault. */

import { readFileSync } from "node:fs"

import { expect, test } from "vitest"

import {
  activity,
  ACTIVITY_TYPES,
  type ActivityFilter,
  commentTicket,
  createTicket,
  type Database,
  recordOutcome,
  updateTicket,
} from "../src/index.ts"
import { board, home, vault } from "./support.ts"

const SECRET = "sk_live_0123456789abcdef-never-shown"
const at = (day: number, hour = 12) => `2026-12-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00+00:00`

function journal() {
  const on = board()
  const keys = vault(home())
  return { on, keys, read: (filter?: ActivityFilter) => activity(on, keys, filter) }
}

function ticket(on: Database, title: string, project: string, day: number) {
  return createTicket(on, title, { project, created_at: at(day), edited_at: at(day) })
}

function run(on: Database, id: string, day: number, status: string, reason = "") {
  on.write((orm) =>
    orm.run(
      `INSERT INTO runs (ticket, title, started_at, ended_at, status, reason, cost_usd)
       VALUES ('${id}', 'x', '${at(day, 10)}', '${at(day, 11)}', '${status}', '${reason}', 0.5)`,
    ),
  )
}

test("events come from every source, newest first", () => {
  const { on, read } = journal()
  const [first, second] = [ticket(on, "First", "alpha", 1), ticket(on, "Second", "beta", 3)]
  run(on, first.id, 2, "done")
  run(on, second.id, 4, "blocked", "needs a token")
  commentTicket(on, second.id, "a long remark nobody should read here", { author: "Salva" })
  recordOutcome(on, { id: first.id, ticket: "First", status: "done", pull_request: "https://x/pull/1" })

  const { events } = read({ perPage: 100 })
  const stamps = events.map(({ at: moment, id }) => `${moment}\n${id}`)
  expect(stamps).toEqual(stamps.toSorted().toReversed())
  expect(events.map(({ type }) => type)).toEqual(
    expect.arrayContaining(["ticket.created", "session.started", "session.done", "session.blocked", "comment.added", "pr.opened"]),
  )
  const blocked = events.find(({ type }) => type === "session.blocked")
  expect(blocked).toMatchObject({ public_id: `${second.prefix}-${second.number}`, detail: { reason: "needs a token", seconds: 3600, cost: 0.5 } })
  expect(JSON.stringify(events)).not.toContain("remark")
})

test("a change of status is written once, and says who moved it", () => {
  const { on, read } = journal()
  const { id } = ticket(on, "Moves", "alpha", 1)
  updateTicket(on, id, { status: "ready" })
  updateTicket(on, id, { status: "ready" })
  on.write((orm) =>
    orm.run(`INSERT INTO audit (ticket, at, who, email, action, detail)
             VALUES ('${id}', (SELECT at FROM ticket_moves), 'Salva', '', 'moved', 'ready')`),
  )
  const moves = read().events.filter(({ type }) => type === "ticket.status")
  expect(moves).toHaveLength(1)
  expect(moves[0]).toMatchObject({ actor: "Salva", detail: { from: "draft", to: "ready" } })
})

test("pages, filters and periods narrow the journal", () => {
  const { on, read } = journal()
  for (let day = 1; day <= 7; day += 1) ticket(on, `T${day}`, "alpha", day)
  ticket(on, "Other", "beta", 5)
  const everything = read({ perPage: 100 }).events
  expect(everything).toHaveLength(8)
  const pages = [1, 2, 3].map((page) => read({ perPage: 3, page }))
  expect(pages.map(({ total }) => total)).toEqual([8, 8, 8])
  expect(pages.flatMap(({ events }) => events.map(({ id }) => id))).toEqual(everything.map(({ id }) => id))
  expect(read({ project: "alpha", perPage: 100 }).events).toHaveLength(7)
  const days = read({ since: at(3, 0), until: at(6, 0), perPage: 100 }).events.map((event) => event.at.slice(0, 10))
  expect([...new Set(days)].toSorted()).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"])
  expect([read({ types: ["session.done"] }).events, read({ types: ["nonsense"] }).events]).toEqual([[], []])
})

test("the vault says what was done to an entry, and never its value", () => {
  const { keys, read } = journal()
  const given = { name: "MA_CLE", kind: "token", values: { value: SECRET }, projects: [], url: "https://secret.example/k" }
  const { id } = keys.create(given, "Salva")
  keys.change(id, { values: { value: `${SECRET}-v2` } }, "Salva")
  keys.revoke(id, "Salva")
  const found = read({ perPage: 100 }).events
  expect(found.map(({ type }) => type)).toEqual(["vault.revoked", "vault.replaced", "vault.created"])
  for (const event of found) expect(event).toMatchObject({ actor: "Salva", detail: { name: "MA_CLE" } })
  expect(JSON.stringify(found)).not.toMatch(/never-shown|secret\.example/)
  expect(read({ project: "alpha" }).events).toEqual([])
})

test("the kinds the page filters by are the kinds written here", () => {
  const written = readFileSync(new URL("../../../apps/console/src/lib/activity.ts", import.meta.url), "utf8")
  const [, listed = ""] = /ACTIVITY_TYPES = \[(.*?)\] as const/s.exec(written) ?? []
  expect(Array.from(listed.matchAll(/"([a-z.]+)"/g), ([, type]) => type)).toEqual([...ACTIVITY_TYPES])
})
