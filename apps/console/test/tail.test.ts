/** What following the session logs costs: how often their folder is read, and which of them are dated. */

import { appendFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"

import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { folder } from "../../../packages/db/test/support.ts"
import { Hub } from "../src/server/hub.ts"
import { Tail } from "../src/server/tail.ts"

vi.mock("node:fs", async (original) => {
  const real = await original<typeof import("node:fs")>()
  return { ...real, readdirSync: vi.fn(real.readdirSync), statSync: vi.fn(real.statSync) }
})

const MINUTE = 60_000
const OLD = "20260801-120000-0000000a.jsonl"
/** What the events of this kind said under that key. */
const told = (published: Parameters<Hub["publish"]>[], kind: string, key: string) =>
  published.flatMap(([one, payload]) => (one === kind ? [payload?.[key]] : []))
const line = (text: string) => `${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text }] } })}\n`

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** A folder of logs nobody writes to any more, beside `OLD`, and what a pass over it costs and says. */
function following(old = 20) {
  const [hub, logs] = [new Hub(), folder()]
  const write = (name: string, text: string, ago = 0) => {
    const at = new Date(Date.now() - ago)
    appendFileSync(join(logs, name), line(text))
    utimesSync(join(logs, name), at, at)
  }
  for (let n = 0; n < old; n += 1) write(`20260701-120000-${String(n).padStart(8, "0")}.jsonl`, "over", 60 * 24 * MINUTE)
  write(OLD, "over", 60 * 24 * MINUTE)
  writeFileSync(join(logs, "ponos.log"), "")
  const tail = new Tail(hub, logs, () => true)
  const publish = vi.spyOn(hub, "publish")
  /** One pass, `after` that long: the readings of the folder, the logs dated, the sessions said, the steps. */
  const pass = (after = 1000) => {
    vi.advanceTimersByTime(after)
    for (const spy of [publish, vi.mocked(readdirSync), vi.mocked(statSync)]) spy.mockClear()
    tail.pass()
    return {
      sessions: told(publish.mock.calls, "sessions", "sessions")[0],
      steps: told(publish.mock.calls, "step", "label"),
      read: vi.mocked(readdirSync).mock.calls.length,
      dated: vi.mocked(statSync).mock.calls.map(([path]) => basename(String(path))),
    }
  }
  return { write, pass }
}

test("a pass reads the folder once, and dates no log that is long over", () => {
  const { write, pass } = following()
  const live = "20260830-120000-1a2b3c4d.jsonl"
  write(live, "one")
  const first = pass()
  expect(first.read).toBe(1)
  expect(first.dated, "the first look dates every log, once").toHaveLength(22)
  expect(pass()).toMatchObject({ read: 1, dated: [live] })
  const other = "20260830-120100-5e6f7a8b.jsonl"
  write(other, "two")
  expect(pass(), "a new log is followed at once").toMatchObject({ read: 1, dated: [live, other], steps: ["two"] })
  let dates = 0
  for (let second = 0; second < 60; second += 1) dates += pass().dated.length
  expect(dates, "a minute: the two followed each time, and the others twice").toBe(60 * 2 + 2 * 21)
})

test("an old log taken up again is followed again", () => {
  const { write, pass } = following()
  expect(pass()).toMatchObject({ sessions: [], steps: [] })
  write(OLD, "back")
  const { sessions, steps } = pass(30_000)
  expect(sessions).toEqual([{ source: "0000000a", log: OLD }])
  expect(steps).toContain("back")
  write(OLD, "still there")
  expect(pass(), "and from then on every second").toMatchObject({ dated: [OLD], steps: ["still there"] })
})

test("a session silent for longer than a log stays live is heard at its next line", () => {
  const { write, pass } = following()
  const live = "20260830-120000-1a2b3c4d.jsonl"
  write(live, "a long command")
  expect(pass().sessions).toHaveLength(1)
  expect(pass(10 * MINUTE).sessions, "it says nothing: it is not shown").toEqual([])
  write(live, "done")
  expect(pass()).toMatchObject({ sessions: [{ log: live }], steps: ["done"] })
})
