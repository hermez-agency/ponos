/** The « On » prompt of a ticket: `test_transitions.py`, and its cases of `tests/functional.py`. */

import { existsSync, rmSync } from "node:fs"
import { join } from "node:path"

import { lastOutcomes, pendingTransitions, type TicketRecord, transitionsOf } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { Transitions } from "../src/transitions.ts"
import { bench, type Bench, type BenchOptions, daemonProcess, serving, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"

vi.setConfig({ testTimeout: 60_000 })

const ANSWERED = "RESULT: ok — noted"
const opened = ({ runner, ...options }: BenchOptions = {}) =>
  bench({ play: { answer: ANSWERED }, runner: { on_interval_seconds: 0, ...runner }, ...options })
/** A ticket the queue does not touch, with its prompt, already seen once. */
async function watched(at: Bench, values: Parameters<Bench["ticket"]>[1] = {}, prompt = "If it is blocked, write it in the brief.") {
  const ticket = at.ticket("Deploy the site", { status: "paused", on_change: prompt, ...values })
  await new Transitions(at.run).run()
  return ticket
}
const statesOf = (at: Bench, { id }: TicketRecord) => transitionsOf(at.board, id).map((row) => [row.old, row.new, row.state])
const optionOf = (at: Bench, name: string) => {
  const args = at.claude.seen().at(-1)?.args ?? []
  return args.includes(name) ? args[args.indexOf(name) + 1] : undefined
}

test("a status that moves runs the prompt once, and a restart does not run it again", async () => {
  const at = opened()
  const ticket = at.ticket("Deploy the site", { status: "paused", on_change: "If it is blocked, write it in the brief." })
  expect([await pass(at.run), sessions(at)], "a first sight is no change").toEqual([[], 0])

  at.set(ticket, { status: "blocked" })
  expect(await pass(at.run)).toMatchObject([{ id: ticket.id, status: "on-ok", kind: "on", transition: "paused → blocked" }])
  expect(sessions(at)).toBe(1)
  const [seen] = at.claude.seen()
  for (const said of ["Old status: paused", "New status: blocked", "write it in the brief.", "Deploy the site"]) {
    expect(seen?.prompt).toContain(said)
  }
  expect(optionOf(at, "--max-budget-usd")).toBe("1.00")

  // Each a runner of its own: what keeps a change from running twice is not in the process.
  for (const _ of [1, 2]) expect(await pass(at.make())).toEqual([])
  expect(sessions(at)).toBe(1)

  at.set(ticket, { status: "paused" })
  expect(await pass(at.make())).toHaveLength(1)
  expect(statesOf(at, ticket)).toEqual([["blocked", "paused", "ok"], ["paused", "blocked", "ok"]])
  expect(transitionsOf(at.board, ticket.id)[0]).toMatchObject({ cost_usd: 0.25, result: "noted" })
  expect(at.now(ticket).status).toBe("paused")
  expect(lastOutcomes(at.board).map(({ status }) => status)).toEqual(["on-ok", "on-ok"])
})

test("one that fails says so on the ticket, leaves its status alone and is not tried again", async () => {
  const at = opened()
  const ticket = await watched(at)
  at.set(ticket, { status: "blocked" })
  at.claude.play({ stderr: "the network fell", code: 1 })
  expect(await pass(at.run)).toMatchObject([{ status: "on-failed" }])
  expect(at.now(ticket).status).toBe("blocked")
  expect(at.comments(ticket)).toContain("« On »")
  expect(at.comments(ticket)).toContain("paused → blocked")
  expect(at.comments(ticket)).toContain("the network fell")
  expect(statesOf(at, ticket)).toEqual([["paused", "blocked", "failed"]])
  const [before] = [sessions(at)]
  expect(await pass(at.make())).toEqual([])
  expect(sessions(at)).toBe(before)
})

test("nothing runs when it is off, nor for an empty prompt, nor for one emptied since", async () => {
  const off = opened({ runner: { on: false } })
  const mute = await watched(off)
  off.set(mute, { status: "blocked" })
  expect([await pass(off.run), sessions(off)]).toEqual([[], 0])

  const at = opened()
  const empty = await watched(at, {}, "")
  at.set(empty, { status: "blocked" })
  await pass(at.run)
  expect(sessions(at)).toBe(0)

  // Seen under the reserve, so only written down; then emptied before there is room to run it.
  let percent = 99
  const usage = { used: () => Promise.resolve({ percent, resetsAt: Date.now() / 1000 + 3600 }), read: () => Promise.resolve(null), lastRead: () => Date.now() / 1000, tokenExpired: () => false }
  const short = opened({ usage, runner: { credit_reserve_percent: 10, wait_for_credits: true } })
  const emptied = await watched(short)
  short.set(emptied, { status: "blocked" })
  await new Transitions(short.run).run()
  expect(statesOf(short, emptied)).toEqual([["paused", "blocked", "pending"]])
  short.set(emptied, { on_change: "" })
  percent = 0
  await new Transitions(short.make()).run()
  expect([statesOf(short, emptied), sessions(short)]).toEqual([[["paused", "blocked", "skipped"]], 0])
})

test("it is no session of the ticket's own: never the dearest model, nor the most effort", async () => {
  const at = opened()
  const ticket = await watched(at, { model: "fable", effort: "max" })
  at.set(ticket, { status: "blocked" })
  await pass(at.run)
  expect([optionOf(at, "--model"), optionOf(at, "--effort")]).toEqual(["opus", "xhigh"])
})

test("what an execution moves or creates wakes no prompt, and its children are one generation down", async () => {
  const at = opened({ play: { answer: ANSWERED, until: "go" }, runner: { on_max_depth: 1 } })
  const ticket = await watched(at)
  at.set(ticket, { status: "blocked" })
  /** One execution, during which the board is moved as its session would. */
  const during = async (effect: () => TicketRecord) => {
    for (const name of ["ready", "go"]) rmSync(join(at.on.root, name), { force: true })
    const running = new Transitions(at.run).run()
    await until(() => existsSync(join(at.on.root, "ready")))
    const born = effect()
    at.go()
    expect(await running).toHaveLength(1)
    return born
  }
  const create = (title: string) => at.ticket(title, { status: "paused", on_change: "Me too." })
  const child = await during(() => {
    at.set(ticket, { status: "done" })
    return create("Child")
  })
  expect([await new Transitions(at.run).run(), sessions(at)], "no loop").toEqual([[], 1])

  at.set(child, { status: "blocked" })
  const grandchild = await during(() => create("Grandchild"))
  expect(transitionsOf(at.board, child.id)[0]).toMatchObject({ depth: 1, state: "ok" })
  at.set(grandchild, { status: "blocked" })
  expect([await new Transitions(at.run).run(), sessions(at)]).toEqual([[], 2])
  expect(transitionsOf(at.board, grandchild.id)[0]).toMatchObject({ state: "skipped", depth: 2 })
})

test("one that never started for want of credit is still to run", async () => {
  const at = opened({ play: { answer: `Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`, code: 1 }, runner: { wait_for_credits: true } })
  const ticket = await watched(at)
  at.set(ticket, { status: "done" })
  expect(await new Transitions(at.run).run()).toEqual([])
  expect(statesOf(at, ticket)).toEqual([["paused", "done", "pending"]])
  at.run.waits.release("spent")
  at.claude.play({ answer: ANSWERED })
  expect(await new Transitions(at.make()).run()).toHaveLength(1)
  expect(statesOf(at, ticket)).toEqual([["paused", "done", "ok"]])
})

test("the board is read no more often than the file says", async () => {
  const at = opened({ runner: { on_interval_seconds: 3600 } })
  const ticket = at.ticket("Deploy the site", { status: "paused", on_change: "Do it." })
  const chapter = new Transitions(at.run)
  await chapter.run()
  at.set(ticket, { status: "blocked" })
  expect([await chapter.run(), pendingTransitions(at.board, 9)]).toEqual([[], []])
})

test("the loop runs it beside its places", async () => {
  const at = opened()
  const ticket = await watched(at)
  serving(at)
  at.set(ticket, { status: "blocked" })
  await until(() => statesOf(at, ticket)[0]?.[2] === "ok")
  expect(sessions(at)).toBe(1)
})

test("a daemon killed under a prompt does not run it again once started again", async () => {
  const at = opened({ play: { answer: ANSWERED, until: "go" } })
  const ticket = await watched(at)
  at.set(ticket, { status: "blocked" })
  const first = daemonProcess(at)
  await until(() => existsSync(join(at.on.root, "ready")))
  await first.kill("SIGKILL")
  expect(statesOf(at, ticket)).toEqual([["paused", "blocked", "running"]])

  at.go()
  // The next change is run, which says that the board was read since; the one cut short is not.
  at.set(ticket, { status: "paused" })
  daemonProcess(at)
  await until(() => statesOf(at, ticket)[0]?.[2] === "ok")
  expect(sessions(at)).toBe(2)
  expect(statesOf(at, ticket)).toEqual([["blocked", "paused", "ok"], ["paused", "blocked", "running"]])
})
