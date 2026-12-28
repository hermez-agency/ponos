/** The contract of the board: one ticket of each sort, on `/api/board` and in the live stream. */

import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { shortened } from "../src/server/board.ts"
import { asked } from "./asking.ts"
import { expectKept } from "./kept.ts"
import { listen, type Listening } from "./listening.ts"
import { ask, builtConsole, home, KNOWN, seed } from "./support.ts"

const TOKEN = "a-token-somebody-chose"
const KEY = { Authorization: `Bearer ${TOKEN}` }
const at = home('[web]\nurl = "https://ponos.example"\n\n[runner]\nmodel = "opus"\n', {
  PONOS_WEB_TOKEN: TOKEN,
})
const { project, notes, held } = seed(at, "cards")

let address = ""
beforeAll(async () => {
  address = await builtConsole(at)
}, 60_000)

type Card = Record<string, unknown> & { title: string; column: string }
interface Shown {
  tickets: Card[]
  hidden?: Record<string, number>
}

/** The clock of a stopped ticket goes on: what it waited is the only figure of a card that moves. */
function still(board: unknown): Shown {
  const { tickets, ...frame } = board as Shown
  return {
    ...frame,
    tickets: tickets.map(({ worktime, ...card }) => ({
      ...card,
      worktime: worktime && { ...worktime, paused: Math.round((worktime as { paused: number }).paused / 60) },
    })),
  }
}

async function boards(query = ""): Promise<Shown> {
  const { body, status } = await ask(address, "GET", `/api/board${query}`, { headers: KEY })
  expect(status).toBe(200)
  const board = still(body)
  expectKept(board, `the board${query}`, [at], KNOWN)
  return board
}

describe("the board", () => {
  test("every card says what it said, in the same order", async () => {
    const { tickets, hidden } = await boards()
    const card = (title: string) => tickets.find((one) => one.title === title)
    expect(hidden).toEqual({ done: 3 })
    expect(tickets.filter(({ column }) => column === "ready").map(({ title }) => title)[0]).toBe("Noté")
    expect(card("Prêt")).toMatchObject({ project: "Boutique", goal: "Vendre", estimate: { basis: "subtype", tickets: 7 } })
    expect(card("Après")).toMatchObject({ after: expect.arrayContaining([expect.objectContaining({ title: "Prêt" })]), held: { reason: "after" } })
    expect(card("En cours")).toMatchObject({ session_link: "ponos://session/abc-1", phase: { key: "rebase" } })
    expect(card("Bloqué")).toMatchObject({ block: { code: "session.question" }, worktime: { sessions: 2 } })
    expect(card("Bloqué d'avant")).toMatchObject({ block: { code: "runner.crashed" } })
    expect(card("Relecture")).toMatchObject({ ci: { state: "failed", retries: 2 }, excerpt: "Livré\n• La page ici\ncité" })
    expect(card("Refusé")).toMatchObject({ sync: "conflict" })
    expect(card("Refusé, puis repris")).not.toHaveProperty("sync")
    expect(card("Dessiné")).toMatchObject({ project_icon: { kind: "image" } })
  })

  test("all of the closed tickets are there when they are asked for", async () => {
    const { tickets, hidden } = await boards("?closed=all")
    expect(hidden).toBeUndefined()
    expect(tickets.filter(({ column }) => column === "done")).toHaveLength(53)
  })

  test("the page of every ticket says what it said of it", async () => {
    const { tickets } = await boards()
    const opened = new Map<string, Card>()
    for (const { id, title } of tickets.filter((ticket) => !/^Fini [1-5]/.test(ticket.title))) {
      const { body, status } = await ask(address, "GET", `/api/tickets/${String(id)}`, { headers: KEY })
      expect(status, title).toBe(200)
      const [page] = still({ tickets: [body] }).tickets
      expectKept(page, title, [at], KNOWN)
      if (page) opened.set(title, page)
    }
    expect(opened.get("bug: un titre qui le dit")).toMatchObject({ progress: "", earlier: { said: "fusion refusée", at: "" } })
    expect(opened.get("Brouillon")).toMatchObject({ estimate: { basis: "type" }, on: "préviens-moi" })
    expect(opened.get("Relecture")).toMatchObject({ result: expect.stringContaining("Livré"), results: [{ version: 1 }], validation_inherited: "" })
    expect(opened.get("En cours")).toMatchObject({ model_in_use: { full: "claude-opus-4-8", ran: true }, duration: 2.5 })
    expect(opened.get("Lancé")).toMatchObject({ workflow_runs: [{ name: "Rédaction", status: "running" }] })
    const schedules = ["Digest — 2026-11-05", "Né d’une récurrence partie", "Né avant les liens", "Digest — 2026-11-06"].map((title) => opened.get(title)?.["schedule"])
    expect(schedules).toMatchObject([
      { name: "Digest", exists: true },
      { name: "Partie", exists: false },
      { name: "Digest", exists: true },
      { name: "Digest", exists: true },
    ])
    expect(opened.get("Digest — 2026-12-24")).not.toHaveProperty("schedule")
  }, 60_000)

  test.each([
    `project=${project}&type=code&subtype=bug`,
    `project=${project}&subtype=bug&model=claude-haiku-4-5`,
    `project=${project}&type=writing&subtype=bug`,
    `project=${notes}`,
    "type=code",
    "",
  ])("a ticket being written is estimated: %s", async (query) => {
    await asked(address, "GET", `/api/estimate?${query}`, { headers: KEY })
  })
})

const last = (stream: Listening, kind: string) => stream.heard().findLast(({ event }) => event === kind)?.data ?? {}

describe("the board in the stream", () => {
  const open: Listening[] = []
  afterAll(() => {
    for (const one of open) one.cut()
  })
  test("it is sent whole, then as what moved, with the moment it was read", async () => {
    const stream = await listen(address, "/api/events", KEY)
    open.push(stream)
    const heard = (kind: string) => expect.poll(() => stream.heard().some(({ event }) => event === kind), { timeout: 15_000 }).toBe(true)
    await heard("board")
    await heard("sync")
    const drawn = (kind: string) => {
      const { at: _at, kind: _kind, ...said } = last(stream, kind)
      return said
    }
    expectKept(still(drawn("board")), "the board sent whole", [at], KNOWN)
    expect(Object.keys(drawn("sync")).toSorted()).toMatchSnapshot()
    expect(drawn("sync")).toMatchObject({ pending: 0, failed: 0, conflicts: 1, drift: 0, error: "" })

    // Written by another process, as the daemon does; read when the console looks again.
    const board = new DatabaseSync(join(at.state, "ponos.db"))
    board.prepare("UPDATE tickets SET title = 'Prêt, renommé', edited_at = ? WHERE id = ?").run(new Date().toISOString().replace(/\.\d+Z/, "+00:00"), held ?? "")
    board.close()
    await ask(address, "POST", "/api/refresh", { headers: KEY, body: {} })
    await heard("changes")
    const { changed, ...rest } = drawn("changes") as unknown as { changed: { after: string; ticket: Card }[] }
    // The clocks of the stopped tickets moved too: a card of theirs may be told again.
    const cards = changed.filter(({ ticket }) => ticket.title.startsWith("Prêt,"))
    expectKept({ ...rest, cards }, "what moved", [at], KNOWN)
    expect(cards).toHaveLength(1)
  }, 40_000)
})

test("the date of a closed ticket is read once, however many there are to sort", () => {
  const reads = new Map<string, number>()
  const card = (column: string, index: number) => {
    const id = `${column}-${index}`
    return {
      id,
      column,
      get edited() {
        reads.set(id, (reads.get(id) ?? 0) + 1)
        // Spread over the month, in no order.
        return new Date(Date.UTC(2026, 10, 1) + ((index * 97) % 400) * 3_600_000).toISOString()
      },
    }
  }
  const closed = Array.from({ length: 400 }, (_, index) => card("done", index))
  const shown = shortened({ tickets: [...closed, card("ready", 0)] })
  expect(shown["hidden"]).toEqual({ done: 350 })
  // The fifty latest are left, where they were.
  expect(shown.tickets.map(({ id }) => id)).toEqual([
    ...closed.flatMap(({ id }, index) => ((index * 97) % 400 >= 350 ? [id] : [])),
    "ready-0",
  ])
  expect(reads.size).toBe(400)
  expect(new Set(reads.values())).toEqual(new Set([1]))
})
