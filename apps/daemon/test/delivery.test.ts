import { listTickets, rebaseCount, reviewedHead, reviewing } from "@ponos/db"
import { describe, expect, test } from "vitest"

import { MergeLine } from "../src/delivery/line.ts"
import { reportOf } from "../src/delivery/report.ts"
import { deliver, readValidated, scheduled } from "../src/delivery/validated.ts"
import { isBehind } from "../src/github/pull-requests.ts"
import { BRANCH, pull, PULL, scene, type Scene } from "./delivery-support.ts"
import { land, newTicket, reread, sh } from "./support.ts"

const WORKFLOW = { "app.txt": "one\n", ".github/workflows/ci.yml": "on: push\n" }
const from = (seconds: number): string => new Date(Date.now() + seconds * 1000).toISOString()

describe("a validated pull request", () => {
  test("is merged, and its ticket done", async () => {
    const { desk, ticket, landed } = scene()
    expect(await deliver(desk)).toMatchObject([{ status: "done", merged: PULL }])
    expect(landed("new.txt")).toBe("ours")
    expect(reread(desk.board, ticket).status).toBe("done")
    expect(desk.comments[0]).toMatch(/^✅ Merged — PR #1 · squash merge/)
  })

  test("already merged only moves its ticket", async () => {
    const { desk, github } = scene({ given: { pulls: { [PULL]: pull(BRANCH, { state: "MERGED" }) } } })
    expect(await deliver(desk)).toMatchObject([{ status: "done" }])
    expect(github.asked("pr merge")).toBe(0)
    expect(desk.comments[0]).toContain("already merged")
  })

  test("closed rather than merged is a question", async () => {
    const { desk, github } = scene({ given: { pulls: { [PULL]: pull(BRANCH, { state: "CLOSED" }) } } })
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "merge.pr-closed", blocked: true }])
    expect(github.asked("pr merge")).toBe(0)
  })

  test("stays where it is on an answer GitHub did not give", async () => {
    const { desk, ticket } = scene({ given: { offline: true } })
    expect(await deliver(desk)).toEqual([])
    expect(reread(desk.board, ticket).status).toBe("validated")
    expect([desk.stops, desk.comments]).toEqual([[], []])
  })

  test("refused for a missing review is asked about, and never replayed", async () => {
    const refuses = ["1 approving review is required"]
    const { desk, github, remote } = scene({ given: { pulls: { [PULL]: pull(BRANCH, { refuses }) } } })
    const was = sh(remote, "rev-parse", BRANCH)
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "merge.refused", blocked: true }])
    expect(desk.stops[0]?.detail).toContain("approving review")
    expect(github.asked("pr merge")).toBe(1)
    expect(sh(remote, "rev-parse", BRANCH)).toBe(was)
  })

  test("pushed to after its review goes back to review, and merges when validated again", async () => {
    const { desk, ticket, github, remote } = scene()
    reviewing(desk.board, ticket.id, "aaa1111")
    expect(await deliver(desk)).toMatchObject([{ status: "review", moved: PULL }])
    expect(github.asked("pr merge")).toBe(0)
    const head = sh(remote, "rev-parse", BRANCH)
    expect(desk.comments[0]).toContain("aaa1111")
    expect(desk.comments[0]).toContain(head.slice(0, 7))
    expect(reviewedHead(desk.board, ticket.id)).toBe(head)
    desk.set(ticket, { status: "validated" })
    expect(await deliver(desk)).toMatchObject([{ status: "done" }])
  })

  test("with a job still running stays validated, its line with it", async () => {
    const { desk, ticket, github } = scene({
      given: { checks: [{ name: "image", pending: true }] },
      values: { progress: "Merge postponed" },
    })
    expect(await deliver(desk)).toEqual([])
    expect(reread(desk.board, ticket)).toMatchObject({ status: "validated", progress: "Merge postponed" })
    expect(github.asked("pr merge")).toBe(0)
  })

  test("with a red job is never merged, even at the commit reviewed", async () => {
    const { desk, ticket, github, remote } = scene({
      given: { checks: [{ name: "tests", red: "always" }] },
      values: { progress: "Not merged: CI: red." },
      run: { runner: { rebase: false } },
    })
    reviewing(desk.board, ticket.id, sh(remote, "rev-parse", BRANCH))
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "merge.checks-failed", blocked: true }])
    expect(github.asked("pr merge")).toBe(0)
    expect(reread(desk.board, ticket).progress).toBe("")
  })
})

describe("the validated column", () => {
  const post: Scene = { values: { pull_request: "", kind: "publication" } }

  test("sends a ticket without a pull request to be published", async () => {
    const { desk, ticket } = scene(post)
    const { settled, errands } = await readValidated(desk)
    expect(settled).toEqual([])
    expect(errands.map((one) => one.ticket.id)).toEqual([ticket.id])
    expect((await readValidated(desk, new Set([ticket.id]))).errands).toEqual([])
  })

  test("asks about a code ticket with no pull request", async () => {
    const { desk } = scene({ values: { pull_request: "" } })
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "merge.no-pr", blocked: true }])
    expect(desk.sent).toEqual([])
  })

  test("a rehearsal says what it would do, and does none of it", async () => {
    const { desk, github } = scene({ run: { dryRun: true } })
    newTicket(desk.board, "A post", { status: "validated" })
    const done = await deliver(desk)
    expect(done.map((one) => one["status"])).toEqual(["dry-run", "dry-run"])
    expect(desk.said.join("\n")).toContain(`would merge ${PULL}`)
    expect(desk.said.join("\n")).toContain("would publish what it holds")
    expect(github.read().calls).toEqual([])
    expect(listTickets(desk.board, { status: "validated" })).toHaveLength(2)
  })

  test("a date holds a merge back, which stays open to talk", async () => {
    const { desk, ticket, github } = scene({ values: { scheduled: from(3600) } })
    expect(await readValidated(desk)).toMatchObject({ settled: [], errands: [], held: [{ ticket: { id: ticket.id } }] })
    expect(github.read().calls).toEqual([])
    expect(desk.claimed.size).toBe(0)
  })

  test("a date holds a publication back, its comments kept for it", async () => {
    const { desk, ticket } = scene({ values: { ...post.values, scheduled: from(3600) } })
    expect(await deliver(desk)).toEqual([])
    expect(desk.claimed).toEqual(new Set([ticket.id]))
  })

  test("a date past, or that cannot be read, holds nothing back", async () => {
    expect(await deliver(scene({ values: { scheduled: from(-60) } }).desk)).toMatchObject([{ status: "done" }])
    const unreadable = scene({ values: { ...post.values, scheduled: "bientôt" } })
    expect((await readValidated(unreadable.desk)).errands).toHaveLength(1)
  })

  test("what it holds back is listed, soonest first", async () => {
    const { desk } = scene()
    newTicket(desk.board, "later", { status: "validated", scheduled: from(9000) })
    newTicket(desk.board, "soon", { status: "validated", scheduled: from(60) })
    newTicket(desk.board, "elsewhere", { status: "ready", scheduled: from(30) })
    expect((await scheduled(desk)).map((one) => one.ticket.title)).toEqual(["soon", "later"])
  })

  test("under the credit reserve, merges go on and publications wait", async () => {
    const { desk } = scene({ run: { underReserve: () => Promise.resolve(true) } })
    const waiting = newTicket(desk.board, "A post", { status: "validated", kind: "publication" })
    expect(await deliver(desk)).toMatchObject([{ status: "done", merged: PULL }])
    expect(desk.sent).toEqual([])
    expect(desk.claimed.has(waiting.id)).toBe(true)
  })
})

describe("a branch that is behind", () => {
  test("only a refusal a replay could answer is one", () => {
    for (const refusal of ["Pull request is not mergeable: x", "Base branch was modified.", "the head branch is out of date"])
      expect(isBehind(refusal)).toBe(true)
    for (const refusal of ["not mergeable: the base branch policy prohibits the merge", "1 approving review is required"])
      expect(isBehind(refusal)).toBe(false)
  })

  test("is replayed onto its base, pushed, and merged", async () => {
    const { on, desk, ticket, github, landed } = scene({ given: { strict: true } })
    land(on, { "theirs.txt": "theirs\n" })
    expect(await deliver(desk)).toMatchObject([{ status: "done" }])
    expect([landed("new.txt"), landed("theirs.txt")]).toEqual(["ours", "theirs"])
    expect(desk.comments.at(-1)).toContain("replayed onto")
    expect(github.asked("pr merge")).toBe(1)
    expect(rebaseCount(desk.board, ticket.id)).toBe(0)
  })

  test("on a repository with CI, is not merged before the checks of what was pushed", async () => {
    const { on, desk, ticket, github, remote } = scene({ files: WORKFLOW, given: { strict: true } })
    land(on, { "theirs.txt": "theirs\n" })
    expect(await deliver(desk)).toEqual([])
    expect(github.asked("pr merge")).toBe(0)
    expect(reviewedHead(desk.board, ticket.id)).toBe(sh(remote, "rev-parse", BRANCH))
    expect(await deliver(desk)).toMatchObject([{ status: "done" }])
  })

  test("twice replayed and refused again, asks rather than chases its base", async () => {
    const refuses = Array.from({ length: 9 }, () => "Pull request is not mergeable")
    const { desk } = scene({ given: { pulls: { [PULL]: pull(BRANCH, { refuses }) } } })
    expect(await deliver(desk)).toEqual([])
    expect(await deliver(desk)).toMatchObject([{ status: "blocked" }])
    expect(desk.stops[0]).toMatchObject({ code: "merge.base-moving" })
    expect(String(desk.stops[0]?.question)).toContain("2 times")
  })

  test("moved by the runner's own merges, is not held against the ticket", async () => {
    const refuses = Array.from({ length: 5 }, () => "Pull request is not mergeable")
    const { desk } = scene({ given: { pulls: { [PULL]: pull(BRANCH, { refuses }) } } })
    const passes: number[] = []
    for (const sibling of [2, 3, 4]) {
      passes.push((await deliver(desk)).length)
      desk.line.landed(`https://github.com/x/y/pull/${sibling}`)
    }
    expect(passes).toEqual([0, 0, 1])
    expect(desk.stops).toEqual([])
  })
})

describe("the line of a repository", () => {
  test("one merge at a time there, whatever became of the one before", async () => {
    const line = new MergeLine()
    const order: string[] = []
    const work = (name: string, fails = false) => async () => {
      order.push(`${name} in`)
      await new Promise((done) => setTimeout(done, 5))
      order.push(`${name} out`)
      if (fails) throw new Error(name)
    }
    const first = line.inTurn(PULL, work("a", true))
    const second = line.inTurn("https://github.com/x/y/pull/2", work("b"))
    await expect(first).rejects.toThrow("a")
    await second
    expect(order).toEqual(["a in", "a out", "b in", "b out"])
  })
})

test("a session's report is what it wrote above its verdict", () => {
  expect(reportOf("- `a.py` : les deux gardés\nTests : verts.\n\n**RESULT: ok — résolu**")).toBe(
    "- `a.py` : les deux gardés\nTests : verts.",
  )
  expect(reportOf("RESULT: ok — rien à dire")).toBe("")
  expect(reportOf(`${"line\n".repeat(900)}RESULT: ok`).length).toBeLessThan(3003)
})
