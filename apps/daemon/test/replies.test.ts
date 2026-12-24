/** Answering in the comments, thread by thread: the cases of `test_replies.py` a session is behind. */

import { rmSync } from "node:fs"
import { join } from "node:path"

import { commentTicket, lastOutcomes, RUNNER_NAME, type TicketRecord } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { converse } from "../src/replies.ts"
import { bench, type Bench, type BenchOptions, serving, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"

vi.setConfig({ testTimeout: 40_000 })

const BECAUSE = "Because yesterday's branch was already in review."
const opened = ({ runner, ...options }: BenchOptions = {}) => bench({ play: { answer: BECAUSE }, runner: { reply: true, ...runner }, ...options })

/** A ticket somebody asks something about, under the runner's own report. */
function asked(at: Bench, question = "why this branch name?", values: Parameters<Bench["ticket"]>[1] = {}) {
  const ticket = at.ticket("The header", { status: "review", mission: "Drop the header.", ...values })
  const report = commentTicket(at.board, ticket.id, at.run.voice.report(at.run.voice.verdict("review"), "Done."), { author: RUNNER_NAME })
  says(at, ticket, question, String(report.id))
  return { ticket, discussion: String(report.id) }
}
const says = (at: Bench, { id }: Pick<TicketRecord, "id">, text: string, discussion = "") =>
  String(commentTicket(at.board, id, text, { author: "Ana", ...(discussion && { discussion }) }).id)
const threadOf = (at: Bench, { id }: TicketRecord) => at.run.ledger.comments(id)
const last = (at: Bench, ticket: TicketRecord) => threadOf(at, ticket).at(-1)
const optionOf = (args: readonly string[] = [], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)

test("a comment is answered in its thread, by a session that works on nothing", async () => {
  const at = opened()
  const { ticket, discussion } = asked(at)
  expect(await converse(at.run)).toMatchObject([{ id: ticket.id, status: "answered", kind: "comment", project: "Site", cost_usd: 0.25 }])
  expect(last(at, ticket)).toMatchObject({ text: BECAUSE, discussion })
  const [seen] = at.claude.seen()
  expect(optionOf(seen?.args, "--permission-mode")).toBe("plan")
  expect(seen?.args).not.toContain("--resume")
  // In the clone itself, which it may read.
  expect(seen?.cwd).toBe(at.clone)
  expect(seen?.prompt).toContain("why this branch name?")
  expect(seen?.prompt).toContain("Drop the header.")
  expect(at.now(ticket).status).toBe("review")
  expect(lastOutcomes(at.board)).toMatchObject([{ status: "answered" }])
  // Answered, so no longer waiting — for this runner or the next one.
  expect([await converse(at.run), await converse(at.make()), sessions(at)]).toEqual([[], [], 1])
})

test("a comment outside any discussion is answered under itself, once", async () => {
  const at = opened()
  const ticket = at.ticket("The header", { status: "review" })
  const question = says(at, ticket, "@ponos can you read it again?")
  await converse(at.run)
  expect(last(at, ticket)?.discussion).toBe(question)
  expect([await converse(at.run), sessions(at)]).toEqual([[], 1])
})

test("a second question lands in the same conversation, and one that is gone starts again", async () => {
  const at = opened()
  const { ticket, discussion } = asked(at)
  await converse(at.run)
  says(at, ticket, "and the footer?", discussion)
  await converse(at.make())
  const [first, second] = at.claude.seen()
  const session = optionOf(first?.args, "--session-id")
  expect(optionOf(second?.args, "--resume")).toBe(session)
  expect(second?.prompt.trim()).toContain("and the footer?")
  expect(second?.prompt).not.toContain("Drop the header.")

  // Its conversation pruned: told everything again, in a new one.
  rmSync(join(at.on.root, ".claude"), { recursive: true })
  says(at, ticket, "and the sidebar?", discussion)
  await converse(at.run)
  const fresh = at.claude.seen().at(-1)
  expect(optionOf(fresh?.args, "--session-id")).not.toBe(session)
  expect(fresh?.args).not.toContain("--resume")
  expect(fresh?.prompt).toContain("Drop the header.")
})

test("a session that says nothing is still answered for", async () => {
  const at = opened({ play: { stderr: "it broke", code: 1 } })
  const { ticket } = asked(at)
  await converse(at.run)
  expect(sessions(at)).toBe(1)
  expect(last(at, ticket)?.text).toContain("could not answer")
  expect(last(at, ticket)?.text).toContain("log is")
})

test("a ticket about to run is left to the run, five are answered at a time, one thread each", async () => {
  const at = opened()
  const busy = asked(at).ticket
  at.run.claimed.add(busy.id)
  expect(await converse(at.run)).toEqual([])

  const two = asked(at, "why?").ticket
  says(at, two, "@ponos and here?")
  expect([(await converse(at.run)).length, (await converse(at.run)).length]).toEqual([1, 1])
  for (let index = 0; index < 7; index += 1) asked(at)
  expect(await converse(at.run)).toHaveLength(5)
})

test("a ticket deleted since costs that ticket and nothing else", async () => {
  const at = opened()
  const [kept, gone] = [asked(at).ticket, asked(at).ticket]
  at.run.ledger.trash(gone.id)
  expect((await converse(at.run)).map(({ id }) => id)).toEqual([kept.id])
})

// -- the cap ---------------------------------------------------------------------

/** What a loop does: somebody who answers every answer. */
async function chatter(at: Bench, ticket: TicketRecord, discussion: string, turns: number, runner = at.run) {
  for (let turn = 0; turn < turns; turn += 1) {
    if (last(at, ticket)?.author === RUNNER_NAME) says(at, ticket, `and ${turn}?`, discussion)
    await converse(runner)
  }
}

test("two that answer each other stop at the cap, said once, and a restart does not lift it", async () => {
  const at = opened({ runner: { reply_max_per_day: 3 } })
  const { ticket, discussion } = asked(at)
  await chatter(at, ticket, discussion, 6)
  expect(sessions(at)).toBe(3)
  const stops = threadOf(at, ticket).filter(({ text }) => text.includes("@ponos resume"))
  expect(stops).toHaveLength(1)
  expect(stops[0]?.text).toContain("3 times")
  // The question is left waiting, rather than answered by the notice.
  expect(stops[0]?.discussion).not.toBe(discussion)
  const { length } = at.shown
  expect(at.shown.at(-1)?.text ?? "").toContain("which is the cap")
  await chatter(at, ticket, discussion, 3, at.make())
  expect([sessions(at), at.shown.length]).toEqual([3, length])
})

test("a stopped ticket is answered again once somebody asks for it, on its own", async () => {
  const at = opened({ runner: { reply_max_per_day: 1 } })
  const { ticket, discussion } = asked(at)
  await chatter(at, ticket, discussion, 2)
  expect(sessions(at)).toBe(1)
  says(at, ticket, "shall we resume tomorrow?")
  await converse(at.run)
  expect(sessions(at)).toBe(1)

  const word = says(at, ticket, "@ponos resume")
  expect(await converse(at.run)).toEqual([])
  expect([sessions(at), last(at, ticket)?.discussion], "lifting it costs no session").toEqual([1, word])
  await converse(at.run)
  expect(sessions(at)).toBe(2)
})

test("the cap counts a sliding day, and zero removes it", async () => {
  const at = opened({ runner: { reply_max_per_day: 1 } })
  const { ticket, discussion } = asked(at)
  at.board.write((orm) => orm.run(`INSERT INTO reply_log (ticket, at) VALUES ('${ticket.id}', '2020-01-01T00:00:00+00:00')`))
  await converse(at.run)
  expect(sessions(at)).toBe(1)
  at.run.config.runner.reply_max_per_day = 0
  await chatter(at, ticket, discussion, 3)
  expect([sessions(at), threadOf(at, ticket).some(({ text }) => text.includes("@ponos resume"))]).toEqual([4, false])
})

// -- its place in the runner ---------------------------------------------------

test("turned off, or in a dry run, nothing is answered", async () => {
  for (const options of [{ runner: { reply: false } }, { dryRun: true }]) {
    const at = opened(options)
    asked(at)
    expect([await converse(at.run), sessions(at)]).toEqual([[], 0])
  }
})

test("the pass and the loop answer beside their places", async () => {
  for (const isLoop of [false, true]) {
    const at = opened({ runner: { max_concurrent: 1 } })
    const { ticket } = asked(at)
    if (isLoop) serving(at)
    else await pass(at.run)
    await until(() => last(at, ticket)?.text === BECAUSE)
    expect(sessions(at)).toBe(1)
  }
})
