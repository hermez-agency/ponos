/** What a daemon that died, or a board that refuses, leaves to put right — `test_board.py`, `test_delivery.py`. */

import { claim, claimed, getTicket, heldReasons, Run } from "@ponos/db"
import { expect, test } from "vitest"

import { InHand } from "../src/board/in-hand.ts"
import { Queue } from "../src/board/queue.ts"
import { closeMerged, releaseWaiting, sweep } from "../src/board/upkeep.ts"
import { pass } from "../src/pass.ts"
import { bench, type Bench, coded, sessions } from "./bench.ts"

const aged = ({ board }: Bench, id: string, edited = new Date(Date.now() - 1_800_000).toISOString()) =>
  board.client.prepare("UPDATE tickets SET edited_at = ? WHERE id = ?").run(edited, id)
/** The board refuses every write of that ticket. */
const refusing = ({ board }: Bench, id: string) =>
  board.client.exec(`CREATE TRIGGER refused BEFORE UPDATE ON tickets WHEN OLD.id = '${id}' BEGIN SELECT RAISE(ABORT, 'not that one'); END`)
const left = (at: Bench, title: string) => at.ticket(title, { status: "progress", agent: at.run.agentLabel, progress: "Reading a file" })

test("a ticket put back after a crash leaves its last step behind, and says why", () => {
  const at = bench()
  const ticket = left(at, "Left")
  claim(at.board, ticket.id, "ready")
  aged(at, ticket.id)
  expect(sweep(at.run)).toBe(1)
  expect(at.now(ticket)).toMatchObject({ status: "ready", progress: "" })
  expect(at.comments(ticket)).toContain(at.run.voice.say("abandoned-requeued"))
  expect(claimed(at.board).size).toBe(0)
})

test("a publication a crash interrupted is asked about, its step and its claim let go", () => {
  const at = bench()
  const ticket = left(at, "Post it")
  claim(at.board, ticket.id, "validated")
  aged(at, ticket.id)
  expect(sweep(at.run)).toBe(1)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "worktree.interrupted", progress: "" })
  expect(at.comments(ticket)).toContain(at.run.voice.sentence(at.run.voice.say("publication-interrupted", { origin: "validated" })))
  expect(claimed(at.board).size).toBe(0)
})

test("a ticket this run holds is never put back, one with no readable date is", () => {
  const at = bench()
  const [mine, undated] = [left(at, "Mine"), left(at, "Undated")]
  aged(at, mine.id)
  aged(at, undated.id, "some day")
  at.run.claimed.add(mine.id)
  expect(sweep(at.run)).toBe(1)
  expect([at.now(mine).status, at.now(undated).status]).toEqual(["progress", "ready"])
})

test("a claim whose ticket is no longer in progress is let go", () => {
  const at = bench()
  const ticket = at.ticket("Moved", { status: "paused" })
  claim(at.board, ticket.id, "validated")
  expect(sweep(at.run)).toBe(0)
  expect(claimed(at.board).size).toBe(0)
})

test("a ticket that refuses a write stops neither the sweep nor the closing", async () => {
  const at = bench()
  const [one, other] = [left(at, "Refused"), left(at, "Swept")]
  for (const { id } of [one, other]) aged(at, id)
  refusing(at, one.id)
  expect(sweep(at.run)).toBe(1)
  expect(at.now(other).status).toBe("ready")
  expect(at.said.join("\n")).toContain("Refused — not put back")
})

const oneStep = () => [{ label: "One.", detail: "", said: true }]

test("a run left open ends at its last step, or where it started when it has none", () => {
  const at = bench()
  const [walked, still] = [at.ticket("Walked"), at.ticket("Still")]
  const run = Run.start(at.board, { ticket: walked.id }, { describe: oneStep })
  run.event({ type: "assistant", message: { content: [] } })
  Run.start(at.board, { ticket: still.id }, { describe: oneStep })
  at.board.client.exec("UPDATE runs SET started_at = '2026-01-01T10:00:00+00:00'; UPDATE steps SET at = '2026-01-01T10:07:00+00:00'")
  sweep(at.run)
  const ended = at.board.client.prepare("SELECT ended_at FROM runs ORDER BY id").all()
  expect(ended).toEqual([{ ended_at: "2026-01-01T10:07:00+00:00" }, { ended_at: "2026-01-01T10:00:00+00:00" }])
})

test("a merged pull request says so on its ticket; an answer GitHub did not give closes nothing", async () => {
  const at = bench({ play: coded() })
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  at.gh.change((hub) => {
    hub.offline = true
    for (const pull of Object.values(hub.pulls)) pull.state = "MERGED"
  })
  expect(await closeMerged(at.make())).toBe(0)
  expect(at.now(ticket).status).toBe("review")
  at.gh.change((hub) => void (hub.offline = false))
  expect(await closeMerged(at.make())).toBe(1)
  expect(at.comments(ticket)).toContain("Merged — PR #1")
})

test("a ticket after one that was cancelled is blocked, names it, and tells you", async () => {
  const at = bench()
  const first = at.ticket("The first", { status: "cancelled" })
  const then = at.ticket("The second", { status: "waiting", after: [first.id] })
  expect(await releaseWaiting(at.run)).toHaveLength(1)
  expect(at.now(then)).toMatchObject({ status: "blocked", block: "ticket.after-cancelled" })
  expect(at.comments(then)).toContain("SIT-1")
  expect(at.shown).toHaveLength(1)
})

test("why a ready ticket waits is written once until it changes, and never by a dry run", () => {
  for (const dryRun of [false, true]) {
    const at = bench({ dryRun })
    const [one, two] = [at.ticket("One"), at.ticket("Two")]
    const [queue, hand] = [new Queue(at.run), new InHand(() => {})]
    const waiting = () => at.said.filter((line) => line.includes("One — waiting")).length
    queue.explain([one, two], 2)
    queue.explain([one, two], 2)
    expect(waiting()).toBe(1)
    expect(heldReasons(at.board).get(one.id)).toEqual(dryRun ? undefined : { reason: "places", detail: "2" })
    queue.explain([one], 2, { limited: true })
    expect(waiting()).toBe(2)
    hand.take(two.id, "")
    queue.holdRunning([two], hand)
    queue.explain([], 2)
    if (!dryRun) expect([...heldReasons(at.board)]).toEqual([[two.id, { reason: "running", detail: "" }]])
    queue.explain([], 2, { over: true })
    expect(heldReasons(at.board).size).toBe(0)
  }
})

test("a machine short of memory starts nothing, and says so once", async () => {
  const at = bench({ play: coded(), resources: { shortOfMemory: () => 300, overloaded: () => null, shortOfDisk: () => null } })
  const ticket = at.ticket("Later")
  await pass(at.run)
  await pass(at.run)
  expect(getTicket(at.board, ticket.id)?.status).toBe("ready")
  expect(sessions(at)).toBe(0)
  expect(at.said.filter((line) => /memory/i.test(line))).toHaveLength(1)
})

test("a session whose ticket cannot be written back is paid for all the same", async () => {
  const at = bench({ play: { ...coded(), waits: "go" } })
  const ticket = at.ticket("Add a file")
  const passing = pass(at.run)
  while (sessions(at) === 0) await new Promise((next) => setTimeout(next, 20))
  refusing(at, ticket.id)
  at.go()
  await passing
  expect(at.run.spending.today()).toBe(0.25)
})
