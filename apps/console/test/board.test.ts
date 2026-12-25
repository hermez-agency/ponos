/**
 * The contract of the board: one ticket of each sort, read by the installed console and the
 * rewritten one from the same database, on `/api/board` and in the live stream.
 */

import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { both, type Pair, pair } from "./comparing.ts"
import { listen, type Listening } from "./listening.ts"
import { ask, home, seed } from "./support.ts"

const TOKEN = "a-token-somebody-chose"
const KEY = { Authorization: `Bearer ${TOKEN}` }
const at = home('[web]\nurl = "https://ponos.example"\n\n[runner]\nmodel = "opus"\n', {
  PONOS_WEB_TOKEN: TOKEN,
})
const { project, notes, held } = seed(at, "cards")

let consoles: Pair
beforeAll(async () => {
  consoles = await pair(at)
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
  const [python, built] = await Promise.all(
    [consoles.python, consoles.built].map((address) => ask(address, "GET", `/api/board${query}`, { headers: KEY })),
  )
  expect([python?.status, built?.status]).toEqual([200, 200])
  expect(still(built?.body)).toEqual(still(python?.body))
  return still(built?.body)
}

describe("the board", () => {
  test("every card says what the installed console says, in the same order", async () => {
    const { tickets, hidden } = await boards()
    const card = (title: string) => tickets.find((one) => one.title === title)
    expect(hidden).toEqual({ done: 3 })
    // Said here too: two boards that say nothing are alike.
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

  test("the page of every ticket says what the installed console says of it", async () => {
    const { tickets } = await boards()
    const opened = new Map<string, Card>()
    for (const { id, title } of tickets.filter((ticket) => !/^Fini [1-5]/.test(ticket.title))) {
      const path = `/api/tickets/${String(id)}`
      const [python, built] = await Promise.all(
        [consoles.python, consoles.built].map((address) => ask(address, "GET", path, { headers: KEY })),
      )
      expect([python?.status, built?.status], title).toEqual([200, 200])
      const [theirs, ours] = [python, built].map((said) => still({ tickets: [said?.body] }).tickets[0])
      expect(ours, title).toEqual(theirs)
      if (ours) opened.set(title, ours)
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
  ])("a ticket being written is estimated alike: %s", async (query) => {
    await both(consoles, "GET", `/api/estimate?${query}`, { headers: KEY })
  })
})

const last = (stream: Listening, kind: string) => stream.heard().findLast(({ event }) => event === kind)?.data ?? {}

describe("the board in the stream", () => {
  const open: Listening[] = []
  afterAll(() => {
    for (const one of open) one.cut()
  })
  test("it is sent whole, then as what moved, with the moment it was read", async () => {
    const streams = await Promise.all(
      [consoles.python, consoles.built].map((address) => listen(address, "/api/events", KEY)),
    )
    open.push(...streams)
    const heard = (kind: string) =>
      expect.poll(() => streams.every((stream) => kind in Object.groupBy(stream.heard(), ({ event }) => event)), { timeout: 15_000 }).toBe(true)
    await heard("board")
    await heard("sync")
    const drawn = (kind: string) =>
      streams.map((stream) => {
        const { at: _at, kind: _kind, ...said } = last(stream, kind)
        return said
      })
    const [theirs, ours] = drawn("board")
    expect(still(ours)).toEqual(still(theirs))
    const [synced, read] = drawn("sync")
    expect(Object.keys(read ?? {}).toSorted()).toEqual(Object.keys(synced ?? {}).toSorted())
    expect(read).toMatchObject({ pending: 0, failed: 0, conflicts: 1, drift: 0, error: "" })
    expect(synced).toMatchObject({ pending: 0, failed: 0, conflicts: 1, drift: 0, error: "" })

    // Written by another process, as the daemon does; both read it when they look again.
    const board = new DatabaseSync(join(at.state, "ponos.db"))
    board.prepare("UPDATE tickets SET title = 'Prêt, renommé', edited_at = ? WHERE id = ?").run(new Date().toISOString().replace(/\.\d+Z/, "+00:00"), held ?? "")
    board.close()
    await Promise.all([consoles.python, consoles.built].map((address) => ask(address, "POST", "/api/refresh", { headers: KEY, body: {} })))
    await heard("changes")
    const changed = drawn("changes").map((changes) => {
      const { changed: cards, ...rest } = changes as { changed: { after: string; ticket: Card }[] }
      // The clocks of the stopped tickets moved too: a card of theirs may be told again.
      return { ...rest, cards: cards.filter(({ ticket }) => ticket.title.startsWith("Prêt,")) }
    })
    expect(changed[1]).toEqual(changed[0])
    expect(changed[1]?.cards).toHaveLength(1)
  }, 40_000)
})
