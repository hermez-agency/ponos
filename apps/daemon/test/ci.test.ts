import { ciCard, ciRows, keepCi, reworkCounts, StoreError } from "@ponos/db"
import { describe, expect, test } from "vitest"

import { ciState, followCi, isBilling, isDue, RUNNING_SECONDS, SETTLED_SECONDS, settled } from "../src/ci.ts"
import type { Check as Listed } from "../src/github/checks.ts"
import { PATIENCE } from "../src/github/checks.ts"
import type { Check } from "./fake-gh.ts"
import { BRANCH, PULL, pull, scene, type Scene } from "./delivery-support.ts"
import { commit, reread, sh } from "./support.ts"

const checks = (...buckets: string[]): Listed[] =>
  buckets.map((bucket, index) => ({ name: `job-${index}`, bucket, link: `https://ci/${index}` }))

const NOT_STARTED =
  "The job was not started because recent account payments have failed or your spending limit needs to be increased."

describe("what the checks say", () => {
  test("three states are deduced, and no check is no state", () => {
    expect(ciState(checks("pass", "skipping"))).toBe("passed")
    expect(ciState(checks("pass", "pending"))).toBe("pending")
    expect(ciState(checks("pass", ""))).toBe("pending")
    expect(ciState(checks("cancel", "pass"))).toBe("failed")
    expect(ciState(checks("pending", "fail"))).toBe("failed")
    expect(ciState([])).toBe("")
  })

  test("a push puts it back to running until the new checks are in", () => {
    PATIENCE.appear = 60
    const green = settled(null, { url: PULL, head: "aaa", checks: checks("pass") }, 1000)
    expect(green).toMatchObject({ state: "passed", head: "aaa" })
    const again = settled(green, { url: PULL, head: "aaa", checks: checks("pass") }, 1400)
    expect(again).toMatchObject({ state: "passed", since: 1000 })
    const pushed = settled(again, { url: PULL, head: "bbb", checks: [] }, 1500)
    expect(pushed).toMatchObject({ state: "pending", since: 1500 })
    expect(settled(null, { url: PULL, head: "aaa", checks: [] }, 1000).state).toBe("")
    expect(settled(pushed, { url: PULL, head: "bbb", checks: [] }, 1560).state).toBe("")
  })

  test("it is asked often while it runs, and rarely once settled", () => {
    const row = { url: PULL, state: "pending", asked: 1000 }
    expect(isDue(null, PULL, 1000)).toBe(true)
    expect(isDue({ ...row, url: "other" }, PULL, 1000)).toBe(true)
    expect(isDue(row, PULL, 999 + RUNNING_SECONDS)).toBe(false)
    expect(isDue(row, PULL, 1000 + RUNNING_SECONDS)).toBe(true)
    expect(isDue({ ...row, state: "passed" }, PULL, 1000 + RUNNING_SECONDS)).toBe(false)
    expect(isDue({ ...row, state: "passed" }, PULL, 1000 + SETTLED_SECONDS)).toBe(true)
  })

  test("a card draws the row of its own pull request, and the retries spent", () => {
    const row = { url: PULL, state: "failed", checks: [], head: "a", since: 0, asked: 0 }
    expect(ciCard(row, PULL, { retries: 2, limit: 5 })).toMatchObject({ retries: 2, limit: 5, link: `${PULL}/checks` })
    expect(ciCard(row, "https://github.com/x/y/pull/9")).toBeNull()
    expect(ciCard({ ...row, state: "" }, PULL)).toBeNull()
  })

  test("only the account's billing reads as a billing refusal", () => {
    expect(isBilling(NOT_STARTED.toUpperCase())).toBe(true)
    expect(isBilling("The job was not started because the workflow was disabled.")).toBe(false)
    expect(isBilling("")).toBe(false)
  })
})

function review(given: Check[], options: Scene = {}) {
  const made = scene({ ...options, given: { checks: given, ...options.given }, values: { status: "review" } })
  const { desk, ticket } = made
  const row = () => ciRows(desk.board).get(ticket.id)
  /** One reading, due whatever was read before, from the review column. */
  const pass = async () => {
    const known = row()
    if (known) keepCi(desk.board, ticket.id, { ...known, asked: 0 })
    desk.set(ticket, { status: "review" })
    await followCi(desk, [ticket])
    return reread(desk.board, ticket).status
  }
  return { ...made, pass, row, retries: () => reworkCounts(desk.board).get(ticket.id) }
}

describe("the tickets in review", () => {
  test("one carries its CI, is not asked again too soon, and is forgotten once it leaves", async () => {
    const { desk, ticket, github, row } = review([{ name: "core" }, { name: "image", pending: true }])
    expect(await followCi(desk, [ticket])).toBe(1)
    expect(reread(desk.board, ticket)).toMatchObject({ ci: "en cours", status: "review" })
    expect(row()?.checks).toHaveLength(2)
    expect(await followCi(desk, [ticket])).toBe(0)
    expect(github.asked("pr checks")).toBe(1)
    await followCi(desk, [])
    expect(row()).toBeUndefined()
  })

  test("a red one goes back to ready with what to do", async () => {
    const { desk, pass, retries } = review([{ name: "core" }, { name: "tests", red: "always" }])
    expect(await pass()).toBe("ready")
    for (const word of ["1/5", "tests", PULL, "gh run view --log-failed"]) expect(desk.comments.at(-1)).toContain(word)
    expect(retries()).toEqual({ count: 1, baseSaid: false })
  })

  test("a red one is left alone while a job still runs", async () => {
    const { pass, retries } = review([{ name: "core", pending: true }, { name: "tests", red: "always" }])
    expect(await pass()).toBe("review")
    expect(retries()).toBeUndefined()
  })

  test("past the retries, it is blocked with a question and the count starts again", async () => {
    const { desk, pass, retries } = review([{ name: "tests", red: "always" }], { run: { retries: 2 } })
    expect([await pass(), await pass(), await pass()]).toEqual(["ready", "ready", "blocked"])
    expect(desk.stops[0]).toMatchObject({ code: "ci.rework-exhausted", blocked: true, question: { category: "ci" } })
    expect(retries()).toBeUndefined()
  })

  test("a limit of zero never retries", async () => {
    const { pass } = review([{ name: "tests", red: "always" }], { run: { retries: 0 } })
    expect(await pass()).toBe("blocked")
  })

  test("a green one resets the count", async () => {
    const { github, pass, retries } = review([{ name: "tests", red: "always" }])
    await pass()
    github.change((hub) => (hub.checks = [{ name: "tests" }]))
    expect(await pass()).toBe("review")
    expect(retries()).toBeUndefined()
  })

  test("a red that is the account's is left alone", async () => {
    const { desk, pass, retries } = review([{ name: "tests" }], { given: { annotation: NOT_STARTED } })
    expect(await pass()).toBe("review")
    expect([retries(), desk.comments]).toEqual([undefined, []])
  })

  test("a red the base has too is said once, then the ticket's own once the base is green", async () => {
    const { desk, github, pass, retries } = review([{ name: "tests", onBase: true }])
    expect([await pass(), await pass()]).toEqual(["review", "review"])
    expect(desk.comments).toHaveLength(1)
    expect(desk.comments[0]).toContain("main")
    expect(retries()).toEqual({ count: 0, baseSaid: true })
    github.change((hub) => (hub.checks = [{ name: "tests", red: "always" }]))
    expect(await pass()).toBe("ready")
    expect(retries()).toEqual({ count: 1, baseSaid: false })
  })

  test("one in conflict goes back even when its CI is green", async () => {
    const { clone, pass, retries } = review([{ name: "tests" }], { change: { "app.txt": "ours\n" } })

    commit(clone, { "app.txt": "theirs\n" })
    sh(clone, "push", "-q", "origin", "main")
    expect(await pass()).toBe("ready")
    expect(retries()?.count).toBe(1)
  })

  test("one closed, or in a session's hands, is never taken back", async () => {
    const { desk, github, ticket, pass, retries } = review([{ name: "tests", red: "always" }])
    desk.claimed.add(ticket.id)
    expect(await pass()).toBe("review")
    desk.claimed.clear()
    github.change((hub) => (hub.pulls[PULL] = pull(BRANCH, { state: "CLOSED" })))
    expect(await pass()).toBe("review")
    expect(retries()).toBeUndefined()
  })

  test("nothing is written on an answer GitHub did not give, nor on a rehearsal", async () => {
    const offline = review([{ name: "tests", red: "always" }], { given: { offline: true } })
    expect(await offline.pass()).toBe("review")
    expect(offline.row()).toBeUndefined()
    const rehearsal = review([{ name: "tests", red: "always" }], { run: { dryRun: true } })
    expect(await rehearsal.pass()).toBe("review")
    expect(reread(rehearsal.desk.board, rehearsal.ticket).ci).toBe("")
  })

  test("a board that refuses the write does not end the pass", async () => {
    const { desk, ticket } = review([{ name: "tests" }])
    const refusing = { ...desk, set: () => { throw new StoreError("read-only") } }
    expect(await followCi(refusing, [ticket])).toBe(1)
    expect(desk.said.join()).toContain("was not written — read-only")
  })
})
