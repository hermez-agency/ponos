/** What holds the loop back or pushes it on: the reserve, a pause, a request by hand, a validation, an answer. */

import { existsSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { PROPERTIES } from "@ponos/core"
import { beginPause, commentTicket, currentPause, endPause, listTickets, pauseStopped } from "@ponos/db"
import { expect, test } from "vitest"

import { endSession } from "../src/ending.ts"
import { askLaunch, launchAnswer } from "../src/launches.ts"
import { pass } from "../src/pass.ts"
import { run } from "../src/shell.ts"
import { isHeld, requestStop, stopAcknowledged } from "../src/stopping.ts"
import { coded, pulls, serving, sessions } from "./bench.ts"
import { sh } from "./support.ts"
import { until } from "./fake-claude.ts"
import { becomes, held, opened, ran, statusOf, writing } from "./scheduler-support.ts"

test("nothing is started past the reserve, and what waited starts when the window rolls over", async () => {
  let percent = 99
  const usage = { used: () => Promise.resolve({ percent, resetsAt: Date.now() / 1000 + 3600 }), read: () => Promise.resolve(null), lastRead: () => Date.now() / 1000, tokenExpired: () => false }
  const at = opened({ play: held("Spend"), usage, runner: { credit_reserve_percent: 10, wait_for_credits: true } })
  const spend = writing(at, "Spend")
  const { scheduler } = serving(at)
  await until(() => at.said.some((line) => line.includes("reserve")))
  expect(sessions(at)).toBe(0)
  expect(scheduler.snapshot().busy).toEqual([])
  percent = 0
  at.go("Spend")
  await becomes(at, spend, "done")
  expect(ran(at, spend)).toEqual([1])
})

test("while Ponos is paused nothing starts, not even by hand; lifted, the queue goes on", async () => {
  const at = opened({ play: held("Held") })
  beginPause(at.on.state, { mode: "drain" })
  const ticket = writing(at, "Held")
  const { scheduler } = serving(at)
  await until(() => scheduler.snapshot().queue.length === 1)
  expect(scheduler.snapshot().queue).toMatchObject([{ why: "paused" }])
  expect(await launchAnswer(askLaunch(ticket.id), 10)).toMatchObject({ status: "refused" })
  expect(sessions(at)).toBe(0)
  at.go("Held")
  endPause(at.on.state)
  await becomes(at, ticket, "done")
})

test("paused, what is due is born and what is validated waits; the pause is said once", async () => {
  const at = opened({ play: coded() })
  const code = at.ticket("Add a file")
  await pass(at.run)
  const { signals } = serving(at)
  beginPause(at.on.state, { mode: "drain" })
  await until(() => at.said.some((line) => line.startsWith("⏸ paused")))
  at.set(code, { status: "validated" })
  at.run.ledger.create("schedules", "Upkeep", {
    [PROPERTIES.cadence]: "Daily",
    [PROPERTIES.active]: true,
    [PROPERTIES.next_run]: new Date(Date.now() - 60_000).toISOString(),
  })
  signals.nudge()
  await until(() => listTickets(at.board).length === 2)
  signals.nudge()
  await new Promise((next) => setTimeout(next, 2000))
  expect(statusOf(at, code)).toBe("validated")
  expect(at.said.filter((line) => line.startsWith("⏸ paused"))).toHaveLength(1)
  endPause(at.on.state)
  await becomes(at, code, "done")
})

test("a pause whose hour has come ends by itself, and gives back the tickets it stopped", async () => {
  const at = opened({ play: held("Stopped") })
  const stopped = writing(at, "Stopped", { status: "paused" })
  beginPause(at.on.state, { mode: "now", until: new Date(Date.now() + 1500).toISOString() })
  pauseStopped(at.on.state, [stopped.id])
  at.go("Stopped")
  serving(at)
  await becomes(at, stopped, "done")
  expect(currentPause(at.on.state)).toBeNull()
})

test("a ticket asked for by hand starts now; with no place free it says so, unless it is forced", async () => {
  const at = opened({ play: held("Long", "Asked"), runner: { max_concurrent: 1 } })
  const long = writing(at, "Long")
  const asked = writing(at, "Asked", { status: "draft" })
  const { scheduler } = serving(at)
  await becomes(at, long, "progress")
  expect(await launchAnswer(askLaunch(asked.id), 10)).toMatchObject({ status: "full" })
  expect(await launchAnswer(askLaunch(asked.id, { force: true }), 10)).toMatchObject({ status: "started" })
  expect(await launchAnswer(askLaunch(asked.id, { force: true }), 10)).toMatchObject({ status: "started", message: "already running" })
  expect(await launchAnswer(askLaunch("no-such-ticket"), 10)).toMatchObject({ status: "refused" })
  await until(() => scheduler.snapshot().busy.length === 2)
  at.go("Asked")
  at.go("Long")
  await becomes(at, asked, "done")
  await becomes(at, long, "done")
  expect(ran(at, long, asked)).toEqual([1, 1])
})

test("a validated pull request is merged once, beside a session that goes on", async () => {
  const at = opened({ play: { ...coded(), cases: held("Long").cases ?? [] } })
  const code = at.ticket("Add a file")
  serving(at)
  await becomes(at, code, "review")
  const long = writing(at, "Long")
  await becomes(at, long, "progress")
  at.set(code, { status: "validated" })
  await becomes(at, code, "done")
  expect(statusOf(at, long)).toBe("progress")
  expect(pulls(at)).toMatchObject([{ state: "MERGED" }])
  at.go("Long")
  await becomes(at, long, "done")
})

test("asked to stop, it does not wait for its sessions, which go on", async () => {
  const at = opened({ play: { ...coded(), until: "go" } })
  const ticket = at.ticket("Add a file")
  const first = serving(at)
  await until(() => existsSync(join(at.on.root, "ready")))
  await until(() => first.scheduler.snapshot().busy.some(({ adoptable }) => adoptable))
  expect(await first.stop()).toBe("stop")
  expect(statusOf(at, ticket)).toBe("progress")
  // Still followed by the runner that started it, which a process that ends would not be.
  at.go()
  await becomes(at, ticket, "review")
})

test("an answer to a blocked ticket runs it again, and the runner's own word does not", async () => {
  const at = opened({ play: { answer: "WHY: x\nCATEGORY: question\nQUESTION: Which?\nRESULT: blocked — which one" } })
  const ticket = writing(at, "Choose")
  serving(at)
  await becomes(at, ticket, "blocked")
  await new Promise((next) => setTimeout(next, 2500))
  expect(sessions(at)).toBe(1)
  at.claude.play({ writes: { "ANSWER.md": "Blue.\n" }, answer: "RESULT: ok — blue" })
  commentTicket(at.board, ticket.id, "The blue one.", { author: "Someone" })
  await becomes(at, ticket, "done")
  expect(at.claude.seen()[1]?.prompt).toContain("The blue one.")
  expect(sessions(at)).toBe(2)
})

test.each(["pause", "abandon"] as const)("a session asked to %s ends at once, its ticket left to whoever asked", async (action) => {
  const at = opened({ play: { ...coded(), writes: { "half.txt": "half\n" }, waits: "signal" } })
  const ticket = at.ticket("Add a file")
  const { scheduler } = serving(at)
  await until(() => isHeld(ticket.id) && existsSync(join(at.on.root, "ready")))
  requestStop(ticket.id, action)
  at.set(ticket, { status: action === "pause" ? "paused" : "cancelled" })
  expect(await stopAcknowledged(ticket.id, 20)).toBe(true)
  await until(() => scheduler.snapshot().busy.length === 0)
  expect(statusOf(at, ticket)).toBe(action === "pause" ? "paused" : "cancelled")
  expect(isHeld(ticket.id)).toBe(false)
  expect([sessions(at), pulls(at).length]).toEqual([1, 0])
  // The worktree too: whoever asked waits for the session to be gone, then saves it or removes it.
  expect(readdirSync(join(at.on.state, "worktrees"))).toHaveLength(1)
})

test.each([
  ["pause", "paused"],
  ["abandon", "cancelled"],
] as const)("a session told to %s from the console leaves its worktree dealt with", async (action, status) => {
  const at = opened({ play: { ...coded(), writes: { "half.txt": "half\n" }, waits: "signal" } })
  const ticket = at.ticket("Add a file")
  serving(at)
  await until(() => isHeld(ticket.id) && existsSync(join(at.on.root, "ready")))
  const [worktree = ""] = readdirSync(join(at.on.state, "worktrees")).map((name) => join(at.on.state, "worktrees", name))
  // Its own commit is made once it said it was ready, and takes whatever is there.
  await until(() => sh(worktree, "log", "-1", "--format=%s") === "Add new.txt")
  writeFileSync(join(worktree, "rest.txt"), "not committed yet\n")
  await endSession(ticket.id, action)
  at.set(ticket, { status })
  expect(isHeld(ticket.id)).toBe(false)
  expect(existsSync(worktree)).toBe(action === "pause")
  if (action === "pause") {
    const said = await run(["git", "log", "-1", "--format=%s", "--name-only"], { cwd: worktree })
    expect(said.out).toContain("ponos: sauvegarde avant la mise en pause")
    expect(said.out).toContain("rest.txt")
  }
  // Asked again with nothing left to end: nobody is waited for.
  await endSession(ticket.id, action)
  expect(statusOf(at, ticket)).toBe(status)
  expect([sessions(at), pulls(at).length]).toEqual([1, 0])
})
