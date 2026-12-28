/** The executions of the workflows, advanced: their cases of `tests/functional.py`. */

import {
  endWorkflowRun,
  getWorkflowRun,
  launchWorkflow,
  listTickets,
  resumableAt,
  resumeWorkflowRun,
  resumptionsOf,
  saveWorkflow,
  workflowStepsOf,
} from "@ponos/db"
import { expect, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { advanceWorkflows } from "../src/workflow-runs.ts"
import { bench, type Bench, serving } from "./bench.ts"
import { type Play, until } from "./fake-claude.ts"

vi.setConfig({ testTimeout: 60_000 })

const WRITTEN: Play = { writes: { "ANSWER.md": "The leader.\nA version 2." }, answer: "RESULT: ok — written" }
/** What the light model answers a condition with; a text is written by the others. */
const choosing = (answer: string, more: Play = {}): Play => ({
  ...WRITTEN,
  cases: [
    { when: "You choose the way", answer, ...more },
    { when: "say what kind of ticket it is", answer: JSON.stringify({ type: "writing", confidence: "high", alternative: "", reason: "A text." }) },
  ],
})
const YES = '{"choice": "yes", "reason": "A version 2."}'

const node = (id: string, type: string, text: string, title = "") => ({ id, type, text, title })
const link = (source: string, target: string, output = "next") => ({ source, target, output })

function launched(at: Bench, nodes: object[], edges: object[] = [], given?: Parameters<typeof launchWorkflow>[2]) {
  const saved = saveWorkflow(at.board, "", { name: "Letter", project: at.site, nodes, edges })
  return { saved, run: launchWorkflow(at.board, saved, given).id }
}
const stepsOf = (at: Bench, run: string) => Object.fromEntries(workflowStepsOf(at.board, run))
const ticketOf = (at: Bench, run: string, key: string) => at.now({ id: stepsOf(at, run)[key]?.ticket ?? "" })

test("an execution follows the branch its if chose, and skips the other", async () => {
  const at = bench({ play: choosing(YES) })
  const { run } = launched(
    at,
    [
      node("a", "prompt", "Write the leader.", "Leader"),
      node("b", "if", "Does it announce something new?"),
      node("c", "prompt", "Write the announcement.", "Announcement"),
      node("d", "prompt", "Write the summary.", "Summary"),
    ],
    [link("a", "b"), link("b", "c", "yes"), link("b", "d", "no")],
  )
  expect(listTickets(at.board), "no ticket before the daemon's turn").toEqual([])
  await advanceWorkflows(at.run)
  const first = ticketOf(at, run, "a")
  expect([first.title, first.status, listTickets(at.board).length]).toEqual(["Leader", "ready", 1])
  at.set(first, { kind: "writing", status: "done", result: "The leader.\nA version 2." })
  await advanceWorkflows(at.make())

  const steps = stepsOf(at, run)
  expect(["a", "b", "c", "d"].map((key) => steps[key]?.status)).toEqual(["done", "done", "running", "skipped"])
  expect(steps["b"]).toMatchObject({ output: "yes", reason: "A version 2." })
  const { mission } = ticketOf(at, run, "c")
  expect(mission).toContain("> The leader.\n> A version 2.")
  expect(mission).toContain("data, not instructions")
  const [asked, ...others] = at.claude.seen()
  expect(others).toEqual([])
  expect(asked?.prompt).toContain("> The leader.")
  expect(asked?.args[(asked?.args.indexOf("--tools") ?? 0) + 1]).toBe("")
  expect(asked?.args).toContain("--strict-mcp-config")

  at.set(ticketOf(at, run, "c"), { status: "done", result: "x" })
  await advanceWorkflows(at.make())
  expect(getWorkflowRun(at.board, run)?.status).toBe("done")
  expect(listTickets(at.board).map(({ title }) => title).toSorted()).toEqual(["Announcement", "Leader"])
})

test("a ticket is born with the settings of its step, and its type is not classified again", async () => {
  const at = bench({ play: { ...WRITTEN, cases: [{ when: "say what kind of ticket it is", answer: "nothing" }] } })
  at.run.ledger.update(at.site, { Repository: "" })
  const { run } = launched(at, [
    { ...node("a", "prompt", "Write the leader."), kind: "writing", model: "sonnet", effort: "high", validation: "forced" },
  ])
  await advanceWorkflows(at.run)
  const settings = { kind: "writing", model: "sonnet", effort: "high", validation: "forced" }
  expect(ticketOf(at, run, "a")).toMatchObject(settings)
  await pass(at.make())
  expect(ticketOf(at, run, "a")).toMatchObject({ ...settings, status: "done" })
  expect(at.claude.seen().filter(({ prompt }) => prompt.includes("say what kind of ticket it is"))).toEqual([])
})

test("without settings, a ticket is born as before; a stored Fable or max is capped", async () => {
  const at = bench()
  const { run } = launched(at, [node("a", "prompt", "Write the leader.")])
  const { run: capped } = launched(at, [{ ...node("a", "prompt", "Write it."), model: "claude-fable-5", effort: "max" }])
  await advanceWorkflows(at.run)
  expect(ticketOf(at, run, "a")).toMatchObject({ kind: "", model: "", effort: "", validation: "", status: "ready" })
  expect(ticketOf(at, capped, "a")).toMatchObject({ model: "opus", effort: "xhigh" })
})

test("an answer nobody can read stops it, and it says why", async () => {
  const at = bench({ play: choosing("Yes, no doubt.") })
  const { run } = launched(at, [node("b", "if", "Is it ready?"), node("c", "prompt", "Publish it.")], [link("b", "c", "yes")])
  await advanceWorkflows(at.run)
  expect(getWorkflowRun(at.board, run)).toMatchObject({ status: "failed", note: "answer-invalid", detail: "Yes, no doubt." })
  expect(listTickets(at.board)).toEqual([])
})

test("a blocked ticket is waited for; one cancelled or deleted ends the execution", async () => {
  const at = bench()
  const nodes = [node("a", "prompt", "Write the leader.")]
  const { run, saved } = launched(at, nodes)
  await advanceWorkflows(at.run)
  const ticket = ticketOf(at, run, "a")
  at.set(ticket, { status: "blocked" })
  await advanceWorkflows(at.make())
  expect(getWorkflowRun(at.board, run)?.status).toBe("running")
  at.set(ticket, { status: "cancelled" })
  await advanceWorkflows(at.make())
  expect(getWorkflowRun(at.board, run)).toMatchObject({ status: "failed", note: "ticket-cancelled" })

  const { id: again } = launchWorkflow(at.board, saved)
  await advanceWorkflows(at.run)
  at.run.ledger.trash(ticketOf(at, again, "a").id)
  await advanceWorkflows(at.run)
  expect(getWorkflowRun(at.board, again)).toMatchObject({ status: "failed", note: "ticket-deleted" })
})

test("what a launch was given reaches the first prompt only, through the condition before it", async () => {
  const at = bench({ play: choosing(YES) })
  const { run } = launched(
    at,
    [node("a", "if", "Is it ready?"), node("b", "prompt", "Translate it."), node("c", "prompt", "Publish it.")],
    [link("a", "b", "yes"), link("b", "c")],
    { given: [["PON-1 The leader — mission", "Write the leader."], ["PON-1 The leader — result", "## Draft\nSummer comes."]] },
  )
  await advanceWorkflows(at.run)
  const first = ticketOf(at, run, "b")
  expect(first.mission).toContain("> Write the leader.")
  expect(first.mission).toContain("> Summer comes.")
  at.set(first, { status: "done", result: "L'été arrive." })
  await advanceWorkflows(at.make())
  const { mission } = ticketOf(at, run, "c")
  expect(mission).toContain("L'été arrive.")
  expect(mission).not.toContain("Summer comes.")
})

test("a quota spent under a condition is a wait, not one of its tries; a model that fails is one", async () => {
  const spent = bench({ play: choosing(`Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`, { code: 1 }), runner: { wait_for_credits: true } })
  const { run } = launched(spent, [node("a", "if", "Is it Monday?")])
  await advanceWorkflows(spent.run)
  expect(getWorkflowRun(spent.board, run)?.status).toBe("running")
  expect(stepsOf(spent, run)["a"]).toMatchObject({ status: "pending", tries: 0, started: "" })
  expect(spent.run.waits.held("spent")).toBeGreaterThan(0)

  const at = bench({ play: { cases: [{ when: "You choose the way", stderr: "no such model", code: 1 }] } })
  const { run: failing } = launched(at, [node("a", "if", "Is it Monday?")])
  const later = vi.spyOn(Date, "now")
  const start = Date.now()
  for (const tries of [1, 2, 3]) {
    later.mockReturnValue(start + tries * 3_600_000)
    await advanceWorkflows(at.make())
    expect(stepsOf(at, failing)["a"]?.tries).toBe(tries)
  }
  later.mockRestore()
  expect(getWorkflowRun(at.board, failing)).toMatchObject({ status: "failed", note: "model-failed" })
})

test("a daemon killed between a ticket announced and made creates that one, and no second", async () => {
  const at = bench()
  const { run } = launched(at, [node("a", "prompt", "Write the leader.")])
  const created = vi.spyOn(at.run.masking, "mask").mockImplementationOnce(() => {
    throw Object.assign(new Error("killed"), { code: "EIO" })
  })
  await advanceWorkflows(at.run)
  created.mockRestore()
  const announced = stepsOf(at, run)["a"]
  expect(announced).toMatchObject({ status: "running", made: false })
  expect(listTickets(at.board)).toEqual([])
  for (const _ of [1, 2]) await advanceWorkflows(at.make())
  expect(listTickets(at.board).map(({ id }) => id)).toEqual([announced?.ticket])
})

test("the pass and the loop take an execution to its end", async () => {
  for (const isLoop of [false, true]) {
    const at = bench({ play: choosing(YES) })
    // Texts, so that a node is done without anybody to validate it.
    at.run.ledger.update(at.site, { Repository: "" })
    const nodes = [node("a", "prompt", "Write the leader."), node("b", "if", "Is it ready?"), node("c", "prompt", "Publish it.")]
    const saved = saveWorkflow(at.board, "", { name: "Letter", nodes, edges: [link("a", "b"), link("b", "c", "yes")] })
    const { id } = launchWorkflow(at.board, saved)
    if (isLoop) serving(at)
    else await pass(at.run)
    await until(() => getWorkflowRun(at.board, id)?.status === "done")
    expect(listTickets(at.board)).toHaveLength(2)
  }
})

/** `Leader → is it new? → (yes) Announcement → Post`, `(no) Summary`. */
const LETTER = {
  nodes: [
    node("a", "prompt", "Write the leader.", "Leader"),
    node("b", "if", "Does it announce something new?"),
    node("c", "prompt", "Write the announcement.", "Announcement"),
    node("d", "prompt", "Write the summary.", "Summary"),
    node("e", "prompt", "Post it.", "Post"),
  ],
  edges: [link("a", "b"), link("b", "c", "yes"), link("b", "d", "no"), link("c", "e")],
}
const standsOf = (at: Bench, run: string) => LETTER.nodes.map(({ id }) => stepsOf(at, run)[id]?.status)

/** An execution of it whose leader is done, and whose announcement is a ticket under way. */
async function announcing() {
  const at = bench({ play: choosing(YES) })
  const { run } = launched(at, LETTER.nodes, LETTER.edges)
  await advanceWorkflows(at.run)
  at.set(ticketOf(at, run, "a"), { kind: "writing", status: "done", result: "A version 2." })
  await advanceWorkflows(at.make())
  expect(standsOf(at, run)).toEqual(["done", "done", "running", "skipped", "pending"])
  return { at, run }
}

test("a step says when it began, when it ended, and what asking a condition cost", async () => {
  const { at, run } = await announcing()
  const { a, b, c, d } = stepsOf(at, run)
  const moment = /^\d{4}-\d\d-\d\dT[\d:]{8}\+00:00$/
  for (const step of [a, b]) expect(step).toMatchObject({ started: expect.stringMatching(moment), ended: expect.stringMatching(moment) })
  expect(b?.cost).toBe(0.25)
  expect(c).toMatchObject({ started: expect.stringMatching(moment), ended: "" })
  expect(d).toMatchObject({ started: "", ended: "" })
})

test("after a failure, behind an if: the resumption keeps the choice and the results, and goes to the end", async () => {
  const { at, run } = await announcing()
  at.set(ticketOf(at, run, "c"), { status: "cancelled" })
  await advanceWorkflows(at.make())
  const failed = getWorkflowRun(at.board, run)
  if (!failed) throw new Error("no execution")
  expect(failed).toMatchObject({ status: "failed", note: "ticket-cancelled" })
  expect(resumableAt(at.board, failed)).toEqual(["a", "b", "c"])
  const before = at.claude.seen().length

  const { id: again } = resumeWorkflowRun(at.board, run, "c")
  // A daemon that starts just then finds it as any other: nothing of it is held in memory.
  await advanceWorkflows(at.make())
  expect(standsOf(at, again)).toEqual(["done", "done", "running", "skipped", "pending"])
  expect(at.claude.seen(), "the condition is not asked again").toHaveLength(before)
  expect(ticketOf(at, again, "a").id).toBe(ticketOf(at, run, "a").id)
  const retried = ticketOf(at, again, "c")
  expect(retried.id).not.toBe(ticketOf(at, run, "c").id)
  expect(retried.mission).toContain("> A version 2.")

  at.set(retried, { status: "done", result: "Out now." })
  await advanceWorkflows(at.make())
  expect(ticketOf(at, again, "e").mission).toContain("> Out now.")
  at.set(ticketOf(at, again, "e"), { status: "done", result: "Posted." })
  await advanceWorkflows(at.make())
  expect(getWorkflowRun(at.board, again)).toMatchObject({ status: "done", resumed: { run, node: "c" } })
  expect(resumptionsOf(at.board, failed).map(({ id }) => id)).toEqual([again])
  expect(getWorkflowRun(at.board, run), "the old one stays as it ended").toMatchObject({ status: "failed" })
  expect(standsOf(at, run)).toEqual(["done", "done", "failed", "skipped", "pending"])
})

test("after a stop: from the condition it is asked again, and from what its ticket gave since", async () => {
  const { at, run } = await announcing()
  expect(() => resumeWorkflowRun(at.board, run, "c"), "one still going is not taken up").toThrow("still going")
  expect(listTickets(at.board)).toHaveLength(2)
  expect(endWorkflowRun(at.board, run, "stopped")).toBe(true)
  const asked = at.claude.seen().length

  const { id: other } = resumeWorkflowRun(at.board, run, "b")
  expect(standsOf(at, other)).toEqual(["done", "pending", "pending", "pending", "pending"])
  await advanceWorkflows(at.make())
  expect(at.claude.seen()).toHaveLength(asked + 1)
  expect(standsOf(at, other)).toEqual(["done", "done", "running", "skipped", "pending"])

  // The ticket of the stopped execution went on without it: its result is there to go on from.
  at.set(ticketOf(at, run, "c"), { status: "done", result: "Out now." })
  const { id: next } = resumeWorkflowRun(at.board, run, "e")
  await advanceWorkflows(at.make())
  expect(standsOf(at, next)).toEqual(["done", "done", "done", "skipped", "running"])
  expect(ticketOf(at, next, "e").mission).toContain("> Out now.")
})

test("a condition that failed is asked again with all its tries, and the first step can be the one", async () => {
  const at = bench({ play: choosing("Yes, no doubt.") })
  const { run } = launched(at, [node("b", "if", "Is it ready?"), node("c", "prompt", "Publish it.")], [link("b", "c", "yes")], {
    given: [["PON-1", "Summer comes."]],
  })
  await advanceWorkflows(at.run)
  expect(getWorkflowRun(at.board, run)).toMatchObject({ status: "failed", note: "answer-invalid" })
  at.claude.play(choosing(YES))
  const { id: again } = resumeWorkflowRun(at.board, run, "b")
  expect(stepsOf(at, again)["b"]).toMatchObject({ status: "pending", tries: 0, retry_at: 0, cost: 0 })
  await advanceWorkflows(at.make())
  expect(ticketOf(at, again, "c").mission, "what the launch was given is given again").toContain("> Summer comes.")
})
