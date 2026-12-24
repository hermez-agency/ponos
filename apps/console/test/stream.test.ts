/**
 * The contract of the live stream: the installed console and the rewritten one tell a browser
 * the same things, in the same words, and give one that was cut off what it missed and
 * nothing twice.
 */

import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { afterAll, beforeAll, expect, test } from "vitest"

import { type Heard, listen, type Listening } from "./listening.ts"
import { ask, home, seed } from "./support.ts"
import { type Sides, Twins } from "./twins.ts"

const TOKEN = "a-token-somebody-chose"
const KEY = { Authorization: `Bearer ${TOKEN}` }
const LOG = "20261224-120000-1a2b3c4d.jsonl"
const SIDES = ["python", "built"] as const

/** The board is read every few seconds, at a moment each console chooses: board.test.ts compares it. */
const OF_THE_BOARD = ["board", "changes", "sync", "state", "upgrade", "notice"]

const at = home("", { PONOS_WEB_TOKEN: TOKEN })
seed(at)
let twins: Twins
const open: Listening[] = []
beforeAll(async () => {
  twins = await Twins.of(at, KEY)
}, 60_000)
afterAll(() => {
  for (const one of open) one.cut()
})

async function each<T>(work: (side: (typeof SIDES)[number]) => Promise<T> | T): Promise<Sides<T>> {
  const [python, built] = await Promise.all([work("python"), work("built")])
  return { python, built }
}

async function listening(path: (side: (typeof SIDES)[number]) => string, headers: (side: (typeof SIDES)[number]) => object = () => ({})) {
  const streams = await each((side) => listen(twins.address(side), path(side), { ...KEY, ...headers(side) }))
  open.push(streams.python, streams.built)
  return streams
}

const kept = (stream: Listening) => stream.heard().filter(({ event }) => !OF_THE_BOARD.includes(event))
const steps = (stream: Listening) => stream.heard().filter(({ event }) => event === "step")

/** An event without its number and its moment, which are the console's own. */
function said({ event, data: { at: moment, ...data } }: Heard) {
  expect(typeof moment).toBe("number")
  return { event, ...data }
}

/** The states a browser is given, in whatever order the watch came to them. */
const states = (stream: Listening) =>
  Object.fromEntries(kept(stream).flatMap((one) => (one.event === "step" ? [] : [[one.event, said(one)]])))

function expectSame({ python, built }: Sides<Listening>, read: (stream: Listening) => unknown, about: string) {
  twins.expectAlike(read(built), read(python), about)
}

async function until(streams: Sides<Listening>, enough: (stream: Listening) => boolean) {
  await expect.poll(() => SIDES.every((side) => enough(streams[side])), { timeout: 15_000, interval: 50 }).toBe(true)
}

const says = (text: string) => ({ type: "assistant", message: { content: [{ type: "text", text }] } })
const runs = (command: string) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command } }] } })

function log(...events: object[]) {
  for (const { state } of Object.values(twins.homes)) {
    mkdirSync(join(state, "logs"), { recursive: true })
    appendFileSync(join(state, "logs", LOG), events.map((event) => `${JSON.stringify(event)}\n`).join(""))
  }
}

test("a browser is told the same, and after a cut what it missed and nothing twice", async () => {
  for (const { state } of Object.values(twins.homes)) {
    const board = new DatabaseSync(join(state, "ponos.db"))
    board.exec("INSERT INTO sessions (session, ticket, handle, job, started) VALUES ('s1', '1a2b3c4d', '{}', '', '2026-12-24T12:00:00+00:00')")
    board.close()
  }
  log(says("Je lis le ticket.\n\nPuis les tests."), runs("pnpm test"))

  const first = await listening(() => "/api/events")
  await until(first, (stream) => steps(stream).length === 2 && ["sessions", "notifications", "pause"].every((kind) => kind in states(stream)))
  expectSame(first, ({ status }) => status, "the status")
  for (const name of ["content-type", "cache-control", "x-accel-buffering"]) expectSame(first, ({ headers }) => headers[name], name)
  expectSame(first, (stream) => stream.raw().startsWith("retry: 3000\n\n"), "how long to wait before coming back")
  expectSame(first, (stream) => steps(stream).map(said), "the steps")
  expectSame(first, states, "the states")
  expect(states(first.built)["sessions"]).toMatchObject({ sessions: [{ source: "1a2b3c4d", log: LOG }] })

  // The connection is cut, and the session goes on.
  const last = await each((side) => first[side].heard().at(-1)?.id ?? 0)
  for (const side of SIDES) first[side].cut()
  const meanwhile = await listening(() => "/api/events")
  log(runs("echo npm-façade-123456"), says("Reste une étape."))
  await until(meanwhile, (stream) => steps(stream).length === 2)
  expect(JSON.stringify(steps(meanwhile.built)), "a key of the vault is said to nobody").not.toContain("façade")

  // Coming back with the header a browser sends by itself, or with the address a page writes.
  const back = await listening(() => "/api/events", (side) => ({ "Last-Event-ID": String(last[side]) }))
  const again = await listening((side) => `/api/events?after=${last[side]}`)
  for (const streams of [back, again]) {
    await until(streams, (stream) => steps(stream).length === 2)
    expectSame(streams, (stream) => steps(stream).map(said), "what was missed")
    for (const side of SIDES) expect(steps(streams[side]).every(({ id }) => id > last[side])).toBe(true)
    expectSame(streams, states, "the states, whatever was seen")
  }

  // A new tab reads what was said elsewhere: it is not told the steps a second time.
  const fresh = await listening(() => "/api/events?after=nonsense")
  await until(fresh, (stream) => "sessions" in states(stream))
  expectSame(fresh, (stream) => steps(stream).length, "the steps of a new tab")
  for (const side of SIDES) meanwhile[side].cut()

  // The session says its last word: nobody is running any more.
  log({ type: "result", result: "fini" })
  await until(back, (stream) => JSON.stringify(states(stream)["sessions"]).includes('"sessions":[]'))
  expectSame(back, states, "the end of a session")
})

test("what is written from one tab is told to the others", async () => {
  const streams = await listening(() => "/api/events")
  await until(streams, (stream) => "pause" in states(stream))
  const before = await each((side) => kept(streams[side]).length)
  await twins.post("/api/context", { text: "Court." })
  await twins.post("/api/memories", { text: "Un fait." })
  await twins.post("/api/memories/options", { auto_accept: true })
  await twins.post("/api/memories/import")
  await twins.ask("DELETE", "/api/library/1")
  await twins.post("/api/notifications/read")
  await twins.post("/api/runner/resume")
  const news = (stream: Listening, side: (typeof SIDES)[number]) => kept(stream).slice(before[side]).map(said)
  await expect.poll(() => SIDES.every((side) => news(streams[side], side).length === 7), { timeout: 10_000 }).toBe(true)
  twins.expectAlike(news(streams.built, "built"), news(streams.python, "python"), "the news")
})

test("the stream is behind the door like the rest", async () => {
  const [python, built] = await Promise.all(SIDES.map((side) => ask(twins.address(side), "GET", "/api/events")))
  expect(built?.status).toBe(401)
  expect(built?.body).toEqual(python?.body)
})
