/** The loop beside a session under way: what is validated, said or installed meanwhile — `test_runner.py`. */

import { join } from "node:path"

import { Run } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { askFork } from "../src/forks.ts"
import { pass } from "../src/pass.ts"
import { bench, coded, serving, sessions } from "./bench.ts"
import { becomes, held, opened, ran, statusOf, writing } from "./scheduler-support.ts"
import { write } from "./support.ts"

const double = vi.hoisted(() => ({ newer: false }))
vi.mock("../src/installed/newer.ts", () => ({ installNewer: () => Promise.resolve(double.newer) }))

test("a publication validated beside a session takes the free place, before the queue", async () => {
  const at = opened({ play: { ...held("Long", "Queued"), writes: { "ANSWER.md": "Posted.\n" }, answer: "RESULT: ok — posted" } })
  const long = writing(at, "Long")
  serving(at)
  await becomes(at, long, "progress")
  const post = at.ticket("Post", { kind: "publication", status: "review", result: "The post." })
  at.set(post, { status: "validated" })
  await becomes(at, post, "done")
  expect(statusOf(at, long)).toBe("progress")
  at.go("Long")
  await becomes(at, long, "done")
})

test("a ready ticket does not wait for an answer to a comment", async () => {
  const at = bench({ play: { ...held("Ready"), answer: "RESULT: ok — answered" } })
  const talked = at.ticket("Talked about", { status: "review", agent: at.run.agentLabel })
  at.run.ledger.comment(talked.id, "@ponos where is it?")
  const ready = writing(at, "Ready")
  at.go("Ready")
  await pass(at.run)
  expect(ran(at, ready)).toEqual([1])
  expect(at.claude.seen()[0]?.prompt).toContain("Do it: Ready.")
})

test("the session of a ticket is given its mission to the last word", async () => {
  const at = bench({ play: { answer: "RESULT: ok — done" } })
  const mission = `Do it.\n\n${"Every word of it counts. ".repeat(400)}\n\nThis is the last one.`
  at.ticket("Long", { kind: "writing", mission })
  await pass(at.run)
  expect(at.claude.seen()[0]?.prompt).toContain(mission)
})

test("a merge refused for a red check is tried again once somebody validates it again", async () => {
  const files = { "README.md": "one\n", ".github/workflows/ci.yml": "on: pull_request\n" }
  const at = bench({ files, play: coded(), github: { checks: [{ name: "tests", red: "always" }] } })
  const ticket = at.ticket("Add a file")
  serving(at)
  await becomes(at, ticket, "review")
  at.set(ticket, { status: "validated" })
  await becomes(at, ticket, "blocked")
  expect(at.now(ticket).block).toBe("merge.checks-failed")
  at.gh.change((hub) => void (hub.checks = [{ name: "tests" }]))
  at.set(ticket, { status: "validated" })
  await becomes(at, ticket, "done")
})

test("a newer version put in place ends the loop, for the daemon to start again on it", async () => {
  double.newer = true
  try {
    const at = bench()
    const { ended } = serving(at)
    expect(await ended).toBe("reload")
    expect(at.said.join("\n")).toContain("the daemon restarts on it")
  } finally {
    double.newer = false
  }
})

test("one ticket asked for by name leaves the validated column alone", async () => {
  const at = bench({ play: { writes: { "ANSWER.md": "Posted.\n" }, answer: "RESULT: ok — posted" } })
  const post = at.ticket("Post", { kind: "publication", status: "validated", result: "The post." })
  const ticket = writing(at, "Named")
  await pass(at.run, { reference: ticket.id })
  expect([statusOf(at, ticket), statusOf(at, post)]).toEqual(["done", "validated"])
})

test("a ticket started again from a step is a copy cut there, told the message", async () => {
  const at = bench({ play: coded() })
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  const [first] = at.claude.seen()
  const session = first?.args[first.args.indexOf("--session-id") + 1] ?? ""
  const said = { type: "assistant", uuid: "u-1", message: { content: [{ type: "text", text: "One." }] } }
  const run = Run.start(at.board, { ticket: ticket.id, session }, { describe: () => [{ label: "One.", detail: "", said: true }] })
  run.event(said)
  run.end("failed")
  write(join(at.on.root, ".claude/projects/-elsewhere"), { [`${session}.jsonl`]: `${JSON.stringify(said)}\n` })
  await askFork(at.board, { run: run.id ?? 0, position: 1, message: "This time, by the API." })
  at.claude.play(coded("again.txt"))
  at.set(ticket, { status: "ready" })
  await pass(at.run)
  const second = at.claude.seen()[1]
  expect(second?.args.join(" ")).toContain(`--resume ${session} --fork-session`)
  expect(second?.args.join(" ")).toContain("--resume-session-at u-1")
  expect(second?.prompt).toContain("This time, by the API.")
  const runs = at.board.client.prepare("SELECT parent, parent_position FROM runs ORDER BY id DESC LIMIT 1").get()
  expect(runs).toEqual({ parent: run.id, parent_position: 1 })
  expect(sessions(at)).toBe(2)
})

test("a merge that breaks in the runner's own hands blocks its ticket, and the next one is merged", async () => {
  const at = bench({ play: coded() })
  const [first, second] = [at.ticket("Breaks", { priority: 90 }), at.ticket("Merges")]
  await pass(at.run)
  const broken = at.now(first).pull_request
  const real = at.run.github.gh.bind(at.run.github)
  vi.spyOn(at.run.github, "gh").mockImplementation((reference, args, options) => {
    if (args.includes("merge") && args.includes(broken)) throw new TypeError("nobody thought of this one")
    return real(reference, args, options)
  })
  for (const ticket of [first, second]) at.set(ticket, { status: "validated" })
  await pass(at.run)
  expect([statusOf(at, first), statusOf(at, second)]).toEqual(["blocked", "done"])
})
