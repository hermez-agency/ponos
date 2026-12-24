import { join } from "node:path"

import { mended } from "@ponos/db"
import { describe, expect, test } from "vitest"

import { checked, mend } from "../src/delivery/checks.ts"
import { errandJob } from "../src/delivery/desk.ts"
import { deliver } from "../src/delivery/validated.ts"
import { fetch } from "../src/git/worktrees.ts"
import { BRANCH, PULL, scene, type Scene, type Work } from "./delivery-support.ts"
import { commit, reread, sh, write } from "./support.ts"

const NOT_STARTED =
  "The job was not started because recent account payments have failed or your spending limit needs to be increased."
const WORKFLOW = { "app.txt": "one\n", ".github/workflows/ci.yml": "on: push\n" }

const red = (options: Scene = {}) =>
  scene({
    files: WORKFLOW,
    change: { "app.txt": "a bug\n" },
    ...options,
    given: { checks: [{ name: "tests", red: { file: "app.txt", holds: "bug" } }], log: "AssertionError: bug", ...options.given },
  })

const fixing: Work = ({ workdir }) => {
  commit(workdir, { "app.txt": "fixed\n" }, "Fix it")
  return { cost: 0.4, summary: "fixed", answer: "It was a typo.\n\nRESULT: ok — fixed" }
}

/** The pull request's branch checked out, and a session sent after its red checks. */
async function mending(work: Work) {
  const made = red({ run: { work } })
  const { clone, desk, ticket, on, remote } = made
  await fetch(clone)
  const workdir = join(on.root, "work")
  sh(clone, "worktree", "add", "-q", "--detach", workdir, `origin/${BRANCH}`)
  const project = await desk.projectOf(ticket)
  const job = errandJob(desk, ticket, project, { workdir, branch: BRANCH, base: "main" })
  const was = sh(remote, "rev-parse", BRANCH)
  return { ...made, job, answer: await mend(desk, job, PULL, "CI: red."), moved: () => sh(remote, "rev-parse", BRANCH) !== was }
}

describe("a red check", () => {
  test("of its own is repaired by a session, and the merge goes on", async () => {
    const { desk, ticket, landed } = red({ run: { work: fixing } })
    expect(await deliver(desk)).toMatchObject([{ status: "done", cost_usd: 0.4 }])
    expect(landed("app.txt")).toBe("fixed")
    expect(desk.sent).toMatchObject([{ errand: "repair", detail: PULL }])
    for (const said of ["`tests`", "AssertionError: bug"]) expect(desk.sent[0]?.body).toContain(said)
    expect(reread(desk.board, ticket).cost).toBe(0.4)
    expect(desk.line.red.size).toBe(0)
  })

  test("still there after its repair blocks the ticket, and never costs a second session", async () => {
    const { desk, ticket, github, remote } = red({
      run: {
        work: ({ workdir }) => {
          commit(workdir, { "app.txt": "another bug\n" }, "Try")
          return {}
        },
      },
    })
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "merge.checks-failed", blocked: true }])
    expect(desk.stops[0]?.note).toContain(desk.voice.say("repair-still-red"))
    expect(mended(desk.board, ticket.id, sh(remote, "rev-parse", BRANCH))).toBe(true)
    desk.set(ticket, { status: "validated" })
    await deliver(desk)
    expect(desk.sent).toHaveLength(1)
    expect(desk.stops).toHaveLength(2)
    expect(github.asked("pr merge")).toBe(0)
  })

  test("a repair that asks, or commits nothing, pushes nothing", async () => {
    const blocked = await mending(() => ({ ok: false, blocked: true, summary: "unsure", answer: "locator\n\nRESULT: blocked" }))
    expect(blocked.answer.state).toBe("failed")
    for (const said of ["unsure", "locator"]) expect(blocked.answer.said).toContain(said)
    const idle = await mending(() => ({}))
    expect(idle.answer.said).toContain("committed nothing")
    expect([blocked.moved(), idle.moved()]).toEqual([false, false])
    expect((await mend(idle.desk, idle.job, PULL, "CI: red.")).outcome).toBeNull()
  })

  test("a repair that leaves work uncommitted pushes nothing", async () => {
    const left = await mending(({ workdir }) => {
      write(workdir, { "app.txt": "half\n" })
      return {}
    })
    expect(left.answer.said).toContain(left.desk.voice.say("repair-unfinished"))
    expect(left.moved()).toBe(false)
  })

  test("a repair cut for want of credit may be sent again", async () => {
    const cut = await mending(() => ({ ok: false, exhausted: true }))
    expect(cut.answer.state).toBe("failed")
    expect(mended(cut.desk.board, cut.ticket.id, sh(cut.job.workdir, "rev-parse", "HEAD"))).toBe(false)
  })
})

const reading = async (given: Scene["given"]) => {
  const { clone, desk, ticket, github } = scene({ files: WORKFLOW, given: given ?? {} })
  const answer = await checked(desk, { ticket, workdir: clone, base: "main" }, PULL)
  return { ...answer, desk, ticket, reran: github.asked("run rerun") }
}

describe("what a red check is", () => {
  test("green once run again, a flake", async () => {
    const { state, said, reran } = await reading({ checks: [{ name: "tests", red: "once" }] })
    expect([state, reran]).toEqual(["passed", 1])
    expect(said).toContain("flaky")
    expect((await reading({ checks: [{ name: "tests" }] })).reran).toBe(0)
  })

  test("red on the base too, the base's", async () => {
    const { state, said } = await reading({ checks: [{ name: "tests", onBase: true }] })
    expect(state).toBe("base-red")
    expect(said).toContain("`main`")
  })

  test("red here and only here, the pull request's, even beside one the base has", async () => {
    const both = [{ name: "tests", onBase: true }, { name: "lint", red: "always" as const }]
    const { state, said } = await reading({ checks: both })
    expect(state).toBe("failed")
    expect(said).toContain("`lint`")
  })

  test("never started for the billing, the account's, and not run again", async () => {
    const { state, said, desk, ticket, reran } = await reading({ checks: [{ name: "tests" }], annotation: NOT_STARTED })
    expect([state, reran]).toEqual(["billing", 0])
    expect(said).toContain("billing of the x account")
    expect(ticket.block).toBe("ci.billing")
    expect(desk.announced).toHaveLength(1)
  })

  test("never started for anything else, said in GitHub's words", async () => {
    const annotation = "The job was not started because the workflow was disabled."
    const { state, said } = await reading({ checks: [{ name: "tests" }], annotation })
    expect(state).toBe("unstarted")
    expect(said).toContain(annotation)
  })
})
