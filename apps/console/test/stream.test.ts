/** The contract of the live stream: what a browser is told, and one that was cut off gets what it missed and nothing twice. */

import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { afterAll, beforeAll, expect, test } from "vitest"

import { type Heard, listen, type Listening } from "./listening.ts"
import { ask, home, seed } from "./support.ts"
import { Served } from "./desk.ts"

const TOKEN = "a-token-somebody-chose"
const KEY = { Authorization: `Bearer ${TOKEN}` }
const LOG = "20261224-120000-1a2b3c4d.jsonl"

/** The board is read every few seconds, at a moment of its own: board.test.ts has it. */
const OF_THE_BOARD = ["board", "changes", "sync", "state", "upgrade", "notice"]

const at = home("", { PONOS_WEB_TOKEN: TOKEN })
seed(at)
let served: Served
const open: Listening[] = []
beforeAll(async () => {
  // Rung a moment ago: one that had time to settle is read already.
  const board = new DatabaseSync(join(at.state, "ponos.db"))
  board.prepare("UPDATE notifications SET at = ? WHERE read_at = ''").run(new Date().toISOString().replace(/\.\d+Z/, "+00:00"))
  board.close()
  served = await Served.on(at, KEY)
}, 60_000)
afterAll(() => {
  for (const one of open) one.cut()
})

async function listening(path = "/api/events", headers: object = {}): Promise<Listening> {
  const stream = await listen(served.address, path, { ...KEY, ...headers })
  open.push(stream)
  return stream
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

async function until(stream: Listening, enough: (stream: Listening) => boolean) {
  await expect.poll(() => enough(stream), { timeout: 15_000, interval: 50 }).toBe(true)
}

const says = (text: string) => ({ type: "assistant", message: { content: [{ type: "text", text }] } })
const runs = (command: string) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command } }] } })

function log(...events: object[]) {
  const logs = join(served.home.state, "logs")
  mkdirSync(logs, { recursive: true })
  appendFileSync(join(logs, LOG), events.map((event) => `${JSON.stringify(event)}\n`).join(""))
}

test("a browser is told all of it, and after a cut what it missed and nothing twice", async () => {
  const board = new DatabaseSync(join(served.home.state, "ponos.db"))
  board.exec("INSERT INTO sessions (session, ticket, handle, job, started) VALUES ('s1', '1a2b3c4d', '{}', '', '2026-12-24T12:00:00+00:00')")
  board.close()
  log(says("Je lis le ticket.\n\nPuis les tests."), runs("pnpm test"))

  const first = await listening()
  await until(first, (stream) => steps(stream).length === 2 && ["sessions", "notifications", "pause"].every((kind) => kind in states(stream)))
  served.expectKept(first.status, "the status")
  for (const name of ["content-type", "cache-control", "x-accel-buffering"]) served.expectKept(first.headers[name], name)
  expect(first.raw()).toMatch(/^retry: 3000\n\n/)
  served.expectKept(steps(first).map(said), "the steps")
  served.expectKept(states(first), "the states")
  expect(states(first)["sessions"]).toMatchObject({ sessions: [{ source: "1a2b3c4d", log: LOG }] })

  // The connection is cut, and the session goes on.
  const last = first.heard().at(-1)?.id ?? 0
  first.cut()
  const meanwhile = await listening()
  log(runs("echo npm-façade-123456"), says("Reste une étape."))
  await until(meanwhile, (stream) => steps(stream).length === 2)
  expect(JSON.stringify(steps(meanwhile)), "a key of the vault is said to nobody").not.toContain("façade")

  // Coming back with the header a browser sends by itself, or with the address a page writes.
  const back = await listening("/api/events", { "Last-Event-ID": String(last) })
  const again = await listening(`/api/events?after=${last}`)
  for (const stream of [back, again]) {
    await until(stream, (one) => steps(one).length === 2)
    served.expectKept(steps(stream).map(said), "what was missed")
    expect(steps(stream).every(({ id }) => id > last)).toBe(true)
    served.expectKept(states(stream), "the states, whatever was seen")
  }

  // A new tab reads what was said elsewhere: it is not told the steps a second time.
  const fresh = await listening("/api/events?after=nonsense")
  await until(fresh, (stream) => "sessions" in states(stream))
  served.expectKept(steps(fresh).length, "the steps of a new tab")
  meanwhile.cut()

  // The session says its last word: nobody is running any more.
  log({ type: "result", result: "fini" })
  await until(back, (stream) => JSON.stringify(states(stream)["sessions"]).includes('"sessions":[]'))
  served.expectKept(states(back), "the end of a session")
})

test("what is written from one tab is told to the others", async () => {
  const stream = await listening()
  await until(stream, (one) => "pause" in states(one))
  const before = kept(stream).length
  await served.post("/api/context", { text: "Court." })
  await served.post("/api/memories", { text: "Un fait." })
  await served.post("/api/memories/options", { auto_accept: true })
  await served.post("/api/memories/import")
  await served.ask("DELETE", "/api/library/1")
  await served.post("/api/notifications/read")
  await served.post("/api/runner/resume")
  const news = () => kept(stream).slice(before).map(said)
  await expect.poll(() => news().length, { timeout: 10_000 }).toBe(7)
  served.expectKept(news(), "the news")
})

test("the stream is behind the door like the rest", async () => {
  const { body, status } = await ask(served.address, "GET", "/api/events")
  expect(status).toBe(401)
  served.expectKept(body, "the refusal")
})
