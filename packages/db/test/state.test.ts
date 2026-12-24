/** `test_state.py`: what the runner notes for itself, its places, its history and its spending. */

import { appendFileSync, existsSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "vitest"

import {
  bornOf,
  Busy,
  causes,
  chosenRun,
  ciRows,
  claim,
  claimDigest,
  claimed,
  currentPhases,
  enter,
  followedSessions,
  going,
  heldAccounts,
  heldReasons,
  historyLines,
  historyTotals,
  hold,
  holdBilling,
  isRepair,
  keepCi,
  keepPlaces,
  keepReview,
  keepRework,
  lastOutcomes,
  lastPlaces,
  logFile,
  logsDir,
  madeSince,
  mended,
  mending,
  networkRetried,
  occurred,
  occurrencesOf,
  outcomes,
  pruneLogs,
  pruneRecords,
  RealStateRefused,
  rebased,
  recordOutcome,
  release,
  releaseDigest,
  repairing,
  repairOf,
  reviewed,
  reviewedHead,
  reviewing,
  reviewRow,
  reworkCounts,
  scheduler,
  scheduling,
  schema,
  settleBilling,
  Spending,
  spentByProject,
  stamp,
  stateDir,
  takeSlot,
  toReview,
  trackSession,
  unreviewedSchedules,
  untrackSession,
  waitForBase,
  waitForBilling,
  waitingForBase,
  waitingForBilling,
  writtenUp,
  wroteUp,
} from "../src/index.ts"
import { board, folder } from "./support.ts"

test("the installation's state is refused, unnamed or named, however it is spelled", () => {
  const home = "/home/somebody"
  expect(() => stateDir({}, home)).toThrow(RealStateRefused)
  for (const spelled of ["/home/somebody/.local/state", "/home/somebody/x/../.local/state/"]) {
    expect(() => stateDir({ XDG_STATE_HOME: spelled }, home)).toThrow(RealStateRefused)
  }
  expect(stateDir({ XDG_STATE_HOME: "/tmp/one" }, home)).toBe("/tmp/one/ponos")
})

test("a scheduler turned away leaves the lock and its holder alone, and a file left behind holds nobody", () => {
  const state = folder()
  const path = join(state, "scheduler.lock")
  writeFileSync(path, "4194000 2026-09-07T10:00:00+00:00\n")
  expect(scheduler(state)).toBeNull()
  const mine = scheduling(state)
  expect(() => scheduling(state)).toThrow(Busy)
  expect(scheduler(state)?.pid).toBe(process.pid)
  mine.release()
  mine.release()
  expect([scheduler(state), readFileSync(path, "utf8")]).toEqual([null, ""])
  scheduling(state).release()
})

test("a session written down is read back and counted as in flight, with the claims", () => {
  const on = board()
  trackSession(on, { session: "s1", ticket: "aa-bb", handle: { pid: 12 }, job: "" })
  claim(on, "ccdd", "validated")
  expect(followedSessions(on)).toMatchObject([{ session: "s1", ticket: "aabb", handle: { pid: 12 } }])
  expect(going(on, ["ee-ff"])).toEqual(new Set(["aabb", "ccdd", "eeff"]))
  untrackSession(on, "s1")
  release(on, "ccdd")
  expect(going(on, [])).toEqual(new Set())
})

test("a note that cannot be written is no reason to fail, and one that cannot be read spends nothing", () => {
  const on = board()
  on.client.exec("DROP TABLE claims; DROP TABLE write_ups; DROP TABLE mends; DROP TABLE schedule_slots; DROP TABLE rebases")
  claim(on, "a", "ready")
  expect(claimed(on)).toEqual(new Map())
  expect([writtenUp(on, "a"), mended(on, "a", "head"), takeSlot(on, "a", new Date())]).toEqual([true, true, false])
  expect(rebased(on, "a")).toBe(1)
})

test("what a ticket goes through and why one waits are the last thing said", () => {
  const on = board()
  enter(on, "a", "rebase", "main")
  enter(on, "a", "ci")
  expect(currentPhases(on).get("a")).toMatchObject({ phase: "ci", detail: "" })
  hold(on, new Map([["a", { reason: "budget", detail: "10" }]]))
  hold(on, new Map([["b", { reason: "full", detail: "" }]]))
  expect(heldReasons(on)).toEqual(new Map([["b", { reason: "full", detail: "" }]]))
  expect(lastPlaces(on)).toBeNull()
  keepPlaces(on, { free: 1 })
  keepPlaces(on, { free: 2 })
  expect(lastPlaces(on)).toMatchObject({ free: 2 })
})

test("what is done once is done once, and what is counted counts", () => {
  const on = board()
  expect([writtenUp(on, "a"), mended(on, "a", "1")]).toEqual([false, false])
  wroteUp(on, "a")
  mending(on, "a", "1")
  expect([writtenUp(on, "a"), mended(on, "a", "1"), mended(on, "a", "2")]).toEqual([true, true, false])
  expect([rebased(on, "a"), rebased(on, "a"), networkRetried(on, "a"), networkRetried(on, "a")]).toEqual([1, 2, 1, 2])
  waitForBase(on, "a", { base: "main", url: "u", names: ["lint", "tests"] })
  expect(waitingForBase(on, "a")).toEqual({ base: "main", url: "u", names: ["lint", "tests"] })
  repairing(on, "o/r", "main", "aa-bb")
  expect([repairOf(on, "o/r", "main"), repairOf(on, "o/r", "dev"), isRepair(on, "aabb")]).toEqual(["aa-bb", "", true])
  reviewing(on, "a", "abc")
  reviewing(on, "a", "")
  expect(reviewedHead(on, "a")).toBe("abc")
})

test("a billing hold is news once, and goes when nothing waits on it", () => {
  const on = board()
  expect([holdBilling(on, "acme", "Acme", "budget"), holdBilling(on, "acme", "Acme", "budget")]).toEqual([true, false])
  waitForBilling(on, "a", "acme")
  const later = Date.now() / 1000 + 10
  settleBilling(on, new Set(), 0) // too young to be let go
  expect([waitingForBilling(on, "a"), heldAccounts(on).length]).toEqual(["acme", 1])
  settleBilling(on, new Set(["a"]), later)
  expect(waitingForBilling(on, "a")).toBe("acme")
  settleBilling(on, new Set(), later)
  expect([waitingForBilling(on, "a"), heldAccounts(on)]).toEqual(["", []])
})

test("what was read of a pull request is read back, by ticket without dashes", () => {
  const on = board()
  const ci = { url: "u", head: "h", state: "failed", checks: [{ name: "lint" }], since: 1.5, asked: 2 }
  keepCi(on, "aa-bb", ci)
  expect(ciRows(on)).toEqual(new Map([["aabb", ci]]))
  const review = { url: "u", review_id: 1, comment_id: 2, asked: 3.5, pending: [{ body: "é" }], brief: "b" }
  expect(reviewRow(on, "a")).toBeNull()
  keepReview(on, "a", review)
  expect(reviewRow(on, "a")).toEqual(review)
  keepRework(on, "a", { count: 1, baseSaid: true })
  expect(reworkCounts(on)).toEqual(new Map([["a", { count: 1, baseSaid: true }]]))
  keepRework(on, "a", { count: 0, baseSaid: false })
  expect(reworkCounts(on).size).toBe(0)
})

test("an occurrence is taken by one pass only, and a ticket is traced to its schedule", () => {
  const on = board()
  const due = new Date("2026-09-01T08:00:00+02:00")
  expect([takeSlot(on, "aa-bb", due), takeSlot(on, "aabb", due)]).toEqual([true, false])
  const before = new Date(Date.now() - 5000)
  occurred(on, "aa-bb", "skipped", { reason: "still open" })
  expect(madeSince(on, "aabb", before)).toBe(false)
  occurred(on, "aa-bb", "born", { ticket: "cc-dd", title: "un" })
  expect(madeSince(on, "aabb", before)).toBe(true)
  expect([bornOf(on, "ccdd"), bornOf(on, "eeff")]).toEqual(["aabb", ""])
  expect(occurrencesOf(on, "aabb").map((one) => one.outcome)).toEqual(["born", "skipped"])
  toReview(on, "aa-bb")
  expect(unreviewedSchedules(on)).toEqual(new Set(["aabb"]))
  reviewed(on, "aabb")
  expect(unreviewedSchedules(on).size).toBe(0)
})

test("the history is counted off its columns, and a broken line still counts", () => {
  const on = board()
  recordOutcome(on, { id: "a", status: "done", project: "P", cost_usd: 1.5, seconds: 10, merged: true })
  recordOutcome(on, { id: "bb-cc", status: "blocked", project: "P", cost_usd: "0.5", reason: "why" })
  recordOutcome(on, { id: "bbcc", status: "failed", project: "Q", cost_usd: null, code: "ci.red", reason: "x" })
  on.write((orm) => orm.insert(schema.history).values({ at: stamp(), ticket: "d", status: "done", entry: "{broken" }).run())
  expect(historyTotals(on)).toEqual({ handled: 4, spend: 2 })
  expect(outcomes(on).map((line) => [line.id, line.merged, line.reason])).toEqual([
    ["a", true, null],
    ["bb-cc", false, "why"],
    ["bbcc", false, null],
    ["d", false, null],
  ])
  expect(lastOutcomes(on, 3).map((entry) => entry["id"])).toEqual(["bb-cc", "bbcc"])
  expect(historyLines(on, "2020", "2999").map((entry) => entry["id"])).toEqual(["a", "bb-cc", "bbcc", "d"])
  expect([causes(on), causes(on, "a")]).toEqual([new Map([["bbcc", "ci.red"]]), new Map()])
  expect(spentByProject(on, new Date(0))).toEqual([
    { project: "P", sessions: 2, cost: 2 },
    { project: "", sessions: 1, cost: 0 },
    { project: "Q", sessions: 1, cost: 0 },
  ])
  expect([claimDigest(on, "w1"), claimDigest(on, "w1")]).toEqual([true, false])
  releaseDigest(on, "w1")
  expect(claimDigest(on, "w1")).toBe(true)
})

test("the limit proposed reads thirty days, and leaves today out", () => {
  const on = board()
  const spending = new Spending(on, folder(), () => {})
  const add = on.client.prepare("INSERT INTO spending (at, ticket, cost_usd) VALUES (?, '', ?)")
  const noon = new Date()
  noon.setHours(12, 0, 0, 0)
  for (const [days, cost] of [[0, 900], [1, 10], [2, 10], [3, 6], [4, 4], [5, 10], [3, 5], [31, 500]] as const) {
    const at = new Date(noon)
    at.setDate(at.getDate() - days)
    add.run(at.toISOString().replace(".000Z", "+00:00"), cost)
  }
  expect(spending.proposal()).toMatchObject({ days: 5, highest: 11, daily_usd: 15 })
})

test("a session paid while the database refuses is said and counted all the same", () => {
  const [on, state] = [board(), folder()]
  const said: string[] = []
  const spending = new Spending(on, state, (message) => said.push(message))
  const owed = join(state, "spending.owed")
  spending.spend(0)
  spending.spend(1.25, "a")
  expect([spending.today(), existsSync(owed)]).toEqual([1.25, false])
  on.client.exec("ALTER TABLE spending RENAME TO away")
  spending.spend(2, "b")
  spending.spend(3)
  expect(statSync(owed).mode & 0o777).toBe(0o600)
  expect(spending.today()).toBe(5)
  expect(said[0]).toContain("the 2.00 $ a session of b cost could not be written down")
  on.client.exec("ALTER TABLE away RENAME TO spending")
  appendFileSync(owed, "not a line\n")
  expect([spending.today(), readFileSync(owed, "utf8")]).toEqual([6.25, ""])
  expect(spending.today()).toBe(6.25)
  const all = spending.between(new Date(0), new Date(Date.now() + 5000))
  expect(all.map((one) => one.cost)).toEqual([1.25, 2, 3])
})

test("logs and rows past their age go, and work still to run is kept", () => {
  const [on, state] = [board(), folder()]
  const path = logFile(state, "abcd1234", new Date(2026, 0, 2, 3, 4, 5))
  expect(path).toBe(join(logsDir(state), "20260102-030405-abcd1234.jsonl"))
  expect(statSync(logsDir(state)).mode & 0o777).toBe(0o700)
  writeFileSync(path, "")
  utimesSync(path, 1, 1)
  writeFileSync(logFile(state, "recent"), "")
  expect([pruneLogs(state, 0), pruneLogs(state, 30)]).toEqual([0, 1])
  const old = "2020-01-01T00:00:00+00:00"
  on.write((orm) => {
    orm.insert(schema.runs).values({ id: 1, ticket: "a", started_at: old, chosen: true, model: "opus" }).run()
    orm.insert(schema.steps).values({ run: 1, position: 1, at: old, kind: "said" }).run()
    orm.insert(schema.syncJournal).values([{ at: old }, { at: stamp() }]).run()
    orm.insert(schema.transitions).values([{ ticket: "a", seen_at: old }, { ticket: "a", seen_at: old, state: "done" }]).run()
  })
  expect([pruneRecords(on, 0), pruneRecords(on, 30)]).toEqual([0, 3])
  expect(on.read((orm) => orm.select().from(schema.transitions).all())).toMatchObject([{ state: "pending" }])
  expect(chosenRun(on, "a")).toEqual({ model: "opus", status: "", escalated: false })
})
