/** What is run next, and what a runner that died left behind — `board.py`. */

import { claim, listTickets } from "@ponos/db"
import { expect, test } from "vitest"

import { InHand } from "../src/board/in-hand.ts"
import { Queue } from "../src/board/queue.ts"
import { closeMerged, releaseWaiting, sweep } from "../src/board/upkeep.ts"
import { pass } from "../src/pass.ts"
import { bench, type Bench, coded, pulls } from "./bench.ts"

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
/** As if it had been written that long ago. */
const aged = ({ board }: Bench, id: string, minutes: number) =>
  board.client.prepare("UPDATE tickets SET edited_at = ? WHERE id = ?").run(inHours(-minutes / 60), id)

test("what the credit interrupted goes first, then the priority, then the oldest date, then age", async () => {
  const at = bench()
  at.ticket("plain, first written", { created_at: inHours(-5) })
  at.ticket("plain, second", { created_at: inHours(-4) })
  at.ticket("due yesterday", { scheduled: inHours(-24) })
  at.ticket("due an hour ago", { scheduled: inHours(-1) })
  at.ticket("urgent", { priority: 90 })
  at.ticket("interrupted", { priority: 10, waiting: true })
  at.ticket("tomorrow", { scheduled: inHours(24), priority: 100 })
  const { tickets, dated } = await new Queue(at.run).read()
  expect(tickets.map(({ title }) => title)).toEqual([
    "interrupted",
    "urgent",
    "due yesterday",
    "due an hour ago",
    "plain, first written",
    "plain, second",
  ])
  expect(dated.map(({ ticket }) => ticket.title)).toEqual(["tomorrow"])
})

test("a ticket already in hand is never picked again", async () => {
  const at = bench()
  const ticket = at.ticket("Once")
  const [queue, hand] = [new Queue(at.run), new InHand(() => {})]
  expect((await queue.pick([ticket], hand))?.id).toBe(ticket.id)
  expect(await queue.pick([ticket], hand)).toBeNull()
})

test("a ticket a dead runner left claimed goes back to ready, once it is old enough", () => {
  const at = bench()
  const label = at.run.agentLabel
  const [old, recent] = [at.ticket("Old", { status: "progress", agent: label }), at.ticket("Recent", { status: "progress", agent: label })]
  const other = at.ticket("Another machine's", { status: "progress", agent: "someone@else" })
  aged(at, old.id, 30)
  aged(at, other.id, 30)
  expect(sweep(at.run)).toBe(1)
  expect([old, recent, other].map((one) => at.now(one).status)).toEqual(["ready", "progress", "progress"])
})

test("one it was publishing is asked about rather than published twice", () => {
  const at = bench()
  const post = at.ticket("Post", { status: "progress", kind: "publication", agent: at.run.agentLabel })
  claim(at.board, post.id, "validated")
  aged(at, post.id, 30)
  sweep(at.run)
  expect(at.now(post)).toMatchObject({ status: "blocked", block: "worktree.interrupted" })
})

test("a wait that is over makes the ticket ready, and a date still ahead does not", async () => {
  const at = bench()
  const first = at.ticket("First", { status: "done" })
  const free = at.ticket("Free", { status: "waiting", after: [first.id] })
  const early = at.ticket("Early", { status: "waiting", after: [first.id], scheduled: inHours(3) })
  expect(await releaseWaiting(at.run)).toEqual([])
  expect([at.now(free).status, at.now(early).status]).toEqual(["ready", "waiting"])
})

test("a pull request merged by hand closes its ticket, once", async () => {
  const at = bench({ play: coded() })
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  expect(await closeMerged(at.run)).toBe(0)
  at.gh.change((held) => {
    for (const pull of Object.values(held.pulls)) pull.state = "MERGED"
  })
  expect([await closeMerged(at.make()), at.now(ticket).status]).toEqual([1, "done"])
  expect(await closeMerged(at.make())).toBe(0)
  expect(pulls(at)).toHaveLength(1)
  expect(listTickets(at.board)).toHaveLength(1)
})
