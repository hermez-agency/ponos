/** The cases of `test_steering.py` and `test_stopping.py` that are not the console's nor the daemon's. */

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describeEvent } from "@ponos/core"
import { trackSession } from "@ponos/db"
import { expect, test } from "vitest"

import { sessionCommand } from "../src/session/arguments.ts"
import { handleRecord } from "../src/session/handle.ts"
import type { StreamEvent } from "../src/session/stream.ts"
import { drainQueue, prepareQueue, queuePath, routeMessage, steer, steerableSession } from "../src/steering.ts"
import { steeringAnswer } from "../src/steering/hook.ts"
import {
  acknowledgeStop,
  clearStop,
  heldTickets,
  isHeld,
  requestStop,
  stopAcknowledged,
  stopRequested,
  watchStop,
} from "../src/stopping.ts"
import { fakeClaude, isThere, SESSION, start, until } from "./fake-claude.ts"
import { board, machine } from "./support.ts"

const TICKET = "11111111111111111111111111111111"

test("a message sent while the session runs reaches the agent, and its place in the journal", async () => {
  const on = machine()
  const opened = board(on)
  fakeClaude(on, { waits: "go", steered: true, answer: "RESULT: ok — done" })
  const events: StreamEvent[] = []
  const running = start(
    on,
    { steerable: true },
    {
      onEvent: (event) => events.push(event),
      track: (handle) => trackSession(opened, { session: SESSION, ticket: TICKET, handle: handleRecord(handle), job: "job" }),
    },
  )
  await until(() => isThere(on, "ready"))
  expect(steerableSession(opened, TICKET)).toBe(SESSION)
  expect(routeMessage(opened, TICKET, "non, utilise plutôt right.py", { comment: "c1" })).toBe("steer")
  expect(routeMessage(opened, TICKET, "puis lance les tests", { mode: "follow", comment: "c2" })).toBe("follow")
  writeFileSync(join(on.root, "go"), "")
  expect((await running).ok).toBe(true)

  // The correction came with the tool's result; the follow-up kept the session going.
  const steps = events.flatMap(describeEvent)
  const said = steps.filter((step) => step.said).map(({ label }) => label)
  expect(said[0]).toContain("right.py")
  expect(said[0]).not.toContain("puis lance les tests")
  expect(said[1]).toMatch(/block.*puis lance les tests/s)
  expect(steps.filter(({ label }) => label === "Message").map(({ detail }) => detail)).toEqual([
    "non, utilise plutôt right.py",
    "puis lance les tests",
  ])
  expect(drainQueue(SESSION)).toEqual([])
  expect(steerableSession(opened, TICKET)).toBe("")
})

test("a message with no session to read it is left to the comment", () => {
  const opened = board(machine())
  expect(routeMessage(opened, TICKET, "hello")).toBe("")
  // Tracked, but with no queue: a reply, which nobody steers.
  trackSession(opened, { session: "a", ticket: TICKET, handle: { session_id: "a", pid: process.pid }, job: "job" })
  expect(steerableSession(opened, TICKET)).toBe("")
})

test("what a session left unread is drained as its comment", () => {
  machine()
  prepareQueue("s1")
  expect(steer("s1", "late", { comment: "the comment" })).toBe(true)
  expect(steer("nobody", "x")).toBe(false)
  expect(steer("s1", "  ")).toBe(false)
  expect(drainQueue("s1").map(({ comment }) => comment)).toEqual(["the comment"])
  expect(existsSync(queuePath("s1"))).toBe(false)
})

test("the hooks hand over by mode, once", () => {
  machine()
  const queue = prepareQueue("s2")
  expect(steeringAnswer("steer", queue)).toBeNull()
  steer("s2", "one")
  steer("s2", "two", { mode: "follow" })
  expect(JSON.stringify(steeringAnswer("steer", queue))).toMatch(/PostToolUse.*one(?!.*two)/)
  expect(steeringAnswer("follow", queue)).toMatchObject({ decision: "block", reason: expect.stringContaining("two") })
  expect(steeringAnswer("follow", queue)).toBeNull()
  // A correction not yet read when the agent stops is not left behind.
  steer("s2", "three")
  expect(steeringAnswer("follow", queue)).toMatchObject({ reason: expect.stringContaining("three") })
})

test("a steered session carries its hooks, and each is a command a shell can run", () => {
  machine()
  const queue = prepareQueue("s3")
  const command = sessionCommand("claude", "s3", {}, queue)
  const { attribution, hooks } = JSON.parse(command[command.indexOf("--settings") + 1] ?? "")
  expect(attribution).toEqual({ commit: "", pr: "" })
  expect(Object.keys(hooks)).toEqual(["PostToolUse", "Stop"])
  const run = () => execFileSync("sh", ["-c", hooks.PostToolUse[0].hooks[0].command], { input: "{}", encoding: "utf8" })
  expect(run()).toBe("")
  steer("s3", "go left")
  expect(run()).toContain("go left")
})

test("a stop is read until it goes stale, and cleared by the console", async () => {
  const on = machine()
  expect(stopRequested(TICKET)).toBe("")
  requestStop(TICKET, "pause")
  expect(stopRequested("11111111-1111-1111-1111-111111111111")).toBe("pause")
  const path = join(on.state, "stops", `${TICKET}.ask`)
  expect(readFileSync(path, "utf8")).toBe("pause")
  const old = Date.now() / 1000 - 301
  utimesSync(path, old, old)
  expect(stopRequested(TICKET)).toBe("")

  expect(await stopAcknowledged(TICKET, 0)).toBe(false)
  setTimeout(() => acknowledgeStop(TICKET), 50)
  expect(await stopAcknowledged(TICKET, 5)).toBe(true)
  clearStop(TICKET)
  expect(await stopAcknowledged(TICKET, 0)).toBe(false)
})

test("a session is told to stop when its ticket is asked for, and not before", async () => {
  machine()
  const watch = watchStop(TICKET)
  expect(isHeld(TICKET)).toBe(true)
  expect(heldTickets()).toEqual(new Set([TICKET]))
  await new Promise((next) => setTimeout(next, 100))
  expect(watch.asked.aborted).toBe(false)
  requestStop(TICKET, "pause")
  await until(() => watch.asked.aborted, 3000)
  watch.end()
  expect(isHeld(TICKET)).toBe(false)
  // Asked before it began, a session is ended as it starts.
  const next = watchStop(TICKET)
  expect(next.asked.aborted).toBe(true)
  next.end()
})

test("a mark left by a run that died is no session", () => {
  const { state } = machine()
  mkdirSync(join(state, "stops"))
  for (const [pid, held] of [["2147483646", false], ["rubbish", false], [String(process.pid), true]] as const) {
    writeFileSync(join(state, "stops", `${TICKET}.live`), pid)
    expect(isHeld(TICKET)).toBe(held)
  }
})
