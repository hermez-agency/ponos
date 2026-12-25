/** The blocked column read again: `test_unblocking.py`. */

import { commentTicket, lastOutcomes, type TicketRecord } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { readDecision, unblock } from "../src/unblocking.ts"
import { bench, type Bench, type BenchOptions, serving, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"

vi.setConfig({ testTimeout: 40_000 })

const KEEP = "DECISION: keep\nREASON: B is not over."
const opened = ({ runner, ...options }: BenchOptions = {}) => bench({ play: { answer: KEEP }, runner: { unblock: true, ...runner }, ...options })
const HOUR = 3_600_000

/** A blocked ticket, last edited two hours ago unless the case says otherwise. */
function blocked(at: Bench, title: string, { hours = 2, ...values }: Parameters<Bench["ticket"]>[1] & { hours?: number } = {}) {
  const ticket = at.ticket(title, { status: "blocked", ...values })
  aged(at, ticket, new Date(Date.now() - hours * HOUR).toISOString())
  return ticket
}
const aged = (at: Bench, { id }: TicketRecord, moment: string) =>
  at.board.write((orm) => orm.run(`UPDATE tickets SET edited_at = '${moment}' WHERE id = '${id}'`))
const examined = (at: Bench) => at.claude.seen().map(({ prompt }) => /Do it: (.+)\./.exec(prompt)?.[1])

test("the last decision is read, and none without its reason", () => {
  expect(readDecision(KEEP)).toEqual({ decision: "keep", reason: "B is not over." })
  expect(readDecision("DECISION: keep\nREASON: no\n\n**DECISION: unblock**\nREASON: B is done,\nsince noon.")).toEqual({
    decision: "unblock",
    reason: "B is done, since noon.",
  })
  for (const said of ["", "unblock", "DECISION: unblock", "DECISION: perhaps\nREASON: x"]) expect(readDecision(said), said).toBeNull()
})

test("one that can go is put back in ready, its reason on the ticket", async () => {
  const at = opened({ play: { answer: "DECISION: unblock\nREASON: B is done." } })
  const ticket = blocked(at, "A")
  expect(await unblock(at.run)).toMatchObject([{ id: ticket.id, status: "unblocked", kind: "unblock", reason: "B is done." }])
  expect(at.now(ticket).status).toBe("ready")
  expect(at.comments(ticket)).toContain("B is done.")
  expect(at.claude.seen()[0]?.cwd).toBe(at.clone)
  expect(lastOutcomes(at.board)).toMatchObject([{ status: "unblocked" }])
})

test("one that stays says why once, and an answer nobody can read says nothing", async () => {
  const at = opened({ runner: { unblock_interval_seconds: 0 } })
  const ticket = blocked(at, "A")
  const again = async () => {
    at.run.waits.release("unblock")
    aged(at, ticket, "2020-01-01T00:00:00+00:00")
    return unblock(at.run)
  }
  await again()
  await again()
  expect(sessions(at)).toBe(2)
  expect(at.comments(ticket).match(/B is not over\./g)).toHaveLength(1)
  at.claude.play({ answer: "I am not sure." })
  expect(await again()).toEqual([])
  expect(at.now(ticket).status).toBe("blocked")
})

test("not asked for, dry, under the reserve or just read: nothing is spent", async () => {
  const usage = { used: () => Promise.resolve({ percent: 99, resetsAt: Date.now() / 1000 + 3600 }), read: () => Promise.resolve(null), lastRead: () => Date.now() / 1000, tokenExpired: () => false }
  const gates: BenchOptions[] = [
    { runner: { unblock: false } },
    { dryRun: true },
    { usage, runner: { credit_reserve_percent: 10, wait_for_credits: true } },
  ]
  for (const options of gates) {
    const at = opened(options)
    blocked(at, "A")
    expect([await unblock(at.run), sessions(at), at.run.waits.held("unblock")]).toEqual([[], 0, 0])
  }
  const at = opened()
  blocked(at, "A")
  expect([(await unblock(at.run)).length, (await unblock(at.make())).length, sessions(at)]).toEqual([1, 0, 1])
  expect(at.run.waits.held("unblock")).toBeGreaterThan(0)
})

test("only the blocked tickets nobody is on are looked at, each on its own clock", async () => {
  const at = opened()
  blocked(at, "Long blocked")
  blocked(at, "Just stopped", { hours: 0.2 })
  blocked(at, "Out of credit", { waiting: true })
  at.ticket("Ready")
  const answered = blocked(at, "Answered")
  at.run.comment(answered, at.run.voice.report(at.run.voice.verdict("blocked"), "Which one?"))
  commentTicket(at.board, answered.id, "The blue one.", { author: "Ana" })
  aged(at, answered, "2020-01-01T00:00:00+00:00")
  at.run.claimed.add(blocked(at, "Taken").id)
  at.run.waits.hold(`unblock:${blocked(at, "Seen lately").id}`, Date.now() / 1000 + 3600)
  aged(at, blocked(at, "No date"), "")
  await unblock(at.run)
  expect(examined(at).toSorted()).toEqual(["Long blocked", "No date"])
})

test("three at a time, and one that cannot be examined does not stop the others", async () => {
  const at = opened()
  const tickets = ["A", "B", "C", "D"].map((title) => blocked(at, title))
  const projectOf = at.run.projectOf.bind(at.run)
  vi.spyOn(at.run, "projectOf").mockImplementationOnce(() => Promise.reject(Object.assign(new Error("not found"), { code: "ENOENT" }))).mockImplementation(projectOf)
  expect(await unblock(at.run)).toHaveLength(2)
  expect(at.said.join("\n")).toContain("not examined: not found")
  expect(tickets.filter(({ id }) => at.run.waits.held(`unblock:${id}`) === 0)).toHaveLength(1)
})

test("out of credit, the ticket is looked at again at the next pass", async () => {
  const limit = `Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`
  const at = opened({ play: { answer: limit, code: 1 }, runner: { wait_for_credits: true } })
  const ticket = blocked(at, "A")
  expect([await unblock(at.run), sessions(at)]).toEqual([[], 1])
  expect([at.run.waits.held(`unblock:${ticket.id}`), at.comments(ticket), at.now(ticket).status]).toEqual([0, "", "blocked"])
})

test("the session is shown the whole board, a line a ticket, cut past two hundred", async () => {
  const at = opened()
  for (let index = 0; index < 201; index += 1) at.ticket(`Other ${index}`, { status: "done", mission: "" })
  blocked(at, "A", { mission: "It waits." })
  await unblock(at.run)
  const prompt = at.claude.seen()[0]?.prompt ?? ""
  expect(prompt).toMatch(/^- \[done\] Other \d+ \(SIT-\d+\)$/m)
  expect(prompt.match(/^- \[/gm)).toHaveLength(200)
  expect(prompt).toContain("(and 2 more)")
})

test("the pass and the loop read it again beside their places", async () => {
  for (const isLoop of [false, true]) {
    const at = opened({ play: { answer: "DECISION: unblock\nREASON: B is done.", cases: [{ when: "RESULT: ok", writes: { "ANSWER.md": "x\n" }, answer: "RESULT: ok — written" }] } })
    const ticket = blocked(at, "A", { kind: "writing", subtype: "" })
    if (isLoop) serving(at)
    else await pass(at.run)
    // Put back, then run: the queue is read again after it.
    await until(() => at.now(ticket).status === "done" || at.now(ticket).status === "ready")
    expect(at.comments(ticket)).toContain("B is done.")
  }
})
