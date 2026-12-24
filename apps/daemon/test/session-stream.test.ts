/**
 * Recorded sessions, read by the Python and by the rewrite: the same steps, the same cost, the
 * same account. The streams are real ones: every letter and digit of what was said and done
 * was drawn again at random, and only their shape and the last answer are readable.
 */

import { copyFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describeEvent, type Question, type Step } from "@ponos/core"
import { expect, test } from "vitest"

import { isConcluded, isLost, isSignalled, outcomeOf } from "../src/session/ending.ts"
import { follow } from "../src/session/follow.ts"
import type { Handle } from "../src/session/handle.ts"
import type { Outcome } from "../src/session/outcome.ts"
import { pullRequestsOpened } from "../src/session/transcripts.ts"
import { python } from "./python.ts"
import { machine } from "./support.ts"

const STREAMS = join(import.meta.dirname, "streams")

interface Ended {
  code?: string
  stderr?: string
}

function ended(log: string, { code = "0", stderr = "" }: Ended): Handle {
  const handle = {
    session: "s",
    pid: 2 ** 22 + 1, // Past pid_max: nobody's.
    log,
    stderr: `${log}.err`,
    code: `${log}.code`,
    cwd: "/",
    started: Date.now() / 1000,
    timeoutMinutes: 30,
    tmp: "",
  }
  if (code) writeFileSync(handle.code, code)
  writeFileSync(handle.stderr, stderr)
  return handle
}

/** The detail of a plan is JSON, which the two do not space alike. */
function row({ label, detail, said }: Step): unknown[] {
  return [label, label === "Plan" ? JSON.parse(detail) : detail, said]
}

function asked(question: Question | null) {
  if (!question) return null
  const { ask, mode, options, done, why, category, code, commands, profile, url } = question
  return { ask, mode, options, done, why, category, code, commands, profile, url }
}

async function read(handle: Handle) {
  const steps: Step[] = []
  const followed = await follow(handle, { onEvent: (event) => steps.push(...describeEvent(event)) })
  const { log, stderr } = handle
  const outcome = outcomeOf({ ...followed, session: "s", log, stderr, seconds: 0, timeoutMinutes: 30 })
  return { steps: steps.map(row), outcome, opened: pullRequestsOpened(log) }
}

function named(outcome: Outcome): Record<string, unknown> {
  const { session, cost, signedOut, overBudget, question, timedOut, resetsAt: _, ...rest } = outcome
  return {
    ...rest,
    session_id: session,
    cost_usd: cost,
    signed_out: signedOut,
    over_budget: overBudget,
    question: asked(question),
    timed_out: timedOut,
    concluded: isConcluded(outcome),
    signalled: isSignalled(outcome),
    lost: isLost(outcome),
  }
}

/** Both readings of one log. */
async function both(log: string, how: Ended = {}) {
  const handle = ended(log, how)
  const theirs = python("stream", handle) as {
    steps: [string, string, boolean][]
    outcome: Record<string, unknown>
    opened: string[]
  }
  const { resets_at, question, ...outcome } = theirs.outcome
  const ours = await read(handle)
  expect(ours.steps).toEqual(theirs.steps.map(([label, detail, said]) => row({ label, detail, said })))
  expect(named(ours.outcome)).toEqual({ ...outcome, question: question && expect.objectContaining(question as object) })
  expect(Math.abs(ours.outcome.resetsAt - Number(resets_at))).toBeLessThan(30)
  expect(ours.opened).toEqual(theirs.opened)
  return ours
}

function recorded(name: string): string {
  const log = join(machine().root, name)
  copyFileSync(join(STREAMS, name), log)
  return log
}

test("a recorded session that delivered gives the same steps, cost and account", async () => {
  const { steps, outcome, opened } = await both(recorded("done.jsonl"))
  expect(steps.length).toBeGreaterThan(10)
  expect(outcome).toMatchObject({ ok: true, summary: "les factures sont triées par échéance", network: false })
  expect(outcome.cost).toBeGreaterThan(0)
  expect(outcome.caveats).toHaveLength(2)
  expect(outcome.lesson).toBe("Le tri se teste avec TZ=Australia/Sydney.")
  expect(outcome.memories).toEqual(["project | project | Les échéances sont en heure de Paris."])
  expect(opened).toEqual(["https://github.com/acme/widgets/pull/12"])
})

test("a recorded session that asked comes back with its question", async () => {
  const { steps, outcome } = await both(recorded("asked.jsonl"))
  expect(steps.some(([label]) => label === "Error")).toBe(true)
  expect(outcome).toMatchObject({ ok: false, blocked: true })
  expect(outcome.question).toMatchObject({ mode: "choice", options: ["Cette nuit", "Dimanche matin"] })
})

test("a recorded session the API turned away is told from one that failed", async () => {
  const { outcome } = await both(recorded("refused.jsonl"), { code: "1" })
  expect(outcome).toMatchObject({ ok: false, blocked: false, network: true })
})

test("a recorded session cut on its way has no last event, and says it was killed", async () => {
  const { outcome } = await both(recorded("cut.jsonl"), { code: "-9" })
  expect(outcome).toMatchObject({ ok: false, resulted: false, cost: 0, code: -9 })
  expect(isSignalled(outcome)).toBe(true)
  // The tether went with it: nobody wrote how it ended.
  expect((await both(recorded("cut.jsonl"), { code: "" })).outcome.code).toBe(-9)
})

test("a message that is a bare text is no reason to stop listening", () => {
  // The Python raises on it, and drops the live report of the whole session.
  expect(describeEvent({ type: "user", message: { content: "a bare text" } })).toEqual([])
  expect(describeEvent({ type: "assistant", message: "refused" })).toEqual([])
})

const say = (...content: unknown[]) => ({ type: "assistant", message: { content } })
const tool = (name: string, input: unknown) => ({ type: "tool_use", id: "t", name, input })
const result = (text: string, more = {}) => ({ type: "result", result: text, total_cost_usd: 1.5, num_turns: 4, ...more })

test("whatever the shape of an event, the two read it alike", async () => {
  const todos = [
    { content: "Do a", activeForm: "Doing a", status: "completed" },
    { content: "Do  b", activeForm: "Doing b", status: "in_progress" },
    { content: "Do c", status: "whatever" },
    { content: "" },
  ]
  const events = [
    say({ type: "text", text: "I will read the config.\n\n  Then   the tests." }, tool("Bash", { command: "npm test\n--watch" })),
    say({ type: "text", text: "é🙂".repeat(4000) }, tool("Grep", { pattern: "x".repeat(400) }), tool("Read", {})),
    say(tool("mcp__github__create_pull_request", { url: "x/y#3" }), tool("TodoWrite", { todos }), tool("TodoWrite", {})),
    say(tool("Task", { prompt: "look" }), tool("NotebookEdit", { notebook_path: "a.ipynb" }), { type: "thinking" }),
    { type: "ponos", subtype: "message", mode: "steer", text: "non,\nplutôt right.py" },
    { type: "user", message: { content: [{ type: "tool_result", content: "ok" }] } },
    { type: "user", message: { content: [{ type: "tool_result", is_error: true, content: [{ text: "exit" }, { text: "1" }] }] } },
    { type: "system", subtype: "init", model: "m" },
    result("RESULT: ok — done"),
  ]
  const log = join(machine().root, "shapes.jsonl")
  writeFileSync(log, `not json\n[1]\n${events.map((event) => JSON.stringify(event)).join("\n")}`)
  const { steps } = await both(log)
  expect(steps.filter(([label]) => label === "Plan")).toHaveLength(1)
})

test("whatever the way it ended, the two say the same of it", async () => {
  const until = Math.trunc(Date.now() / 1000) + 3600
  const ends: [unknown[], Ended][] = [
    [[result("Fait.\n**RESULT: blocked — quelle page ?**")], {}],
    [[result("no verdict here")], {}],
    [[result("half", { subtype: "error_max_budget_usd", is_error: true })], { code: "1" }],
    [[result(`Claude AI usage limit reached|${until}`, { is_error: true })], { code: "1" }],
    [[result(`Claude AI usage limit reached|${until}000`, { is_error: true })], { code: "1" }],
    [[result("Your credit balance is too low", { is_error: true })], { code: "1" }],
    [[result("I read about the usage limit reached message.\nRESULT: ok — read")], {}],
    [[result("Failed to authenticate. Run claude login", { is_error: true })], { code: "1" }],
    [[], { code: "1", stderr: "No conversation found with session ID: s\n" }],
    [[], { code: "1", stderr: "TypeError: fetch failed ECONNRESET" }],
    [[say({ type: "text", text: "half of it" })], { code: "143" }],
    [[result("ENOTFOUND\nRESULT: blocked — the network is away")], {}],
    [[], { code: "3" }],
  ]
  for (const [events, how] of ends) {
    const log = join(machine().root, "end.jsonl")
    writeFileSync(log, events.map((event) => `${JSON.stringify(event)}\n`).join(""))
    await both(log, how)
  }
}, 60_000)
