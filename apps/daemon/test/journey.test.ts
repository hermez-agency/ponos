/** One piece of work, from its worktree to its merge and to the day nothing is left of it. */

import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { shortId } from "@ponos/core"
import { reviewing } from "@ponos/db"
import { expect, onTestFinished, test, vi } from "vitest"

import { tidy } from "../src/cleanup.ts"
import { followCi } from "../src/ci.ts"
import { deliver } from "../src/delivery/validated.ts"
import { pushBranch } from "../src/git/push.ts"
import { addWorktree, fetch } from "../src/git/worktrees.ts"
import { openPullRequest, pullRequestHead } from "../src/github/pull-requests.ts"
import { deliveryDesk, hub } from "./delivery-support.ts"
import { commit, land, machine, newTicket, repository, reread, sh, write } from "./support.ts"

const DAY = 86_400_000
const CHECKS = [{ name: "tests", red: { file: "app.txt", holds: "bug" } }]

test("work goes from its worktree to its merge: conflict, red CI, validation and cleanup", async () => {
  const on = machine()
  const { clone, remote } = repository(on, { "app.txt": "one\n", ".github/workflows/ci.yml": "on: push\n" })
  const github = hub(on, { checks: CHECKS, log: "AssertionError: a bug" })
  const desk = deliveryDesk(on, {
    project: { name: "Site", path: clone },
    work: ({ workdir }, errand) => {
      if (errand === "resolve") {
        // Settled, and wrong: the CI is what finds it.
        write(workdir, { "app.txt": "theirs, ours and a bug\n" })
        sh(workdir, "add", "-A")
        sh(workdir, "-c", "core.editor=true", "rebase", "--continue")
      } else {
        commit(workdir, { "app.txt": "theirs and ours\n" }, "Repair it")
      }
      return { cost: 0.5, seconds: 30, summary: `${errand}d`, answer: `${errand}\n\nRESULT: ok — done` }
    },
  })
  const ticket = newTicket(desk.board, "Change the header", { status: "progress", kind: "code", mission: "Change it." })

  // A worktree of its own, a commit, a push, a pull request.
  const branch = `ticket/change-the-header-${shortId(ticket.id)}`
  const worktree = join(on.state, "worktrees", `site-${shortId(ticket.id)}`)
  await fetch(clone)
  await addWorktree(clone, worktree, { branch, base: "main" })
  commit(worktree, { "app.txt": "ours\n" }, "Change the header")
  expect((await pushBranch(desk.github, worktree, branch)).ok).toBe(true)
  const url = await openPullRequest(desk.github, worktree, { title: "Change the header", body: "Why.", base: "main", signed: false })
  reviewing(desk.board, ticket.id, await pullRequestHead(desk.github, url))
  desk.set(ticket, { status: "review", pull_request: url })

  // In review its CI is green, and nothing is merged before somebody says so.
  await followCi(desk, [ticket])
  expect(reread(desk.board, ticket)).toMatchObject({ status: "review", ci: "réussi" })
  expect(await deliver(desk)).toEqual([])
  expect(github.asked("pr merge")).toBe(0)

  // Validated, once somebody else changed the same line.
  land(on, { "app.txt": "theirs\n" })
  desk.set(ticket, { status: "validated" })
  expect(await deliver(desk)).toMatchObject([{ status: "done", merged: url, cost_usd: 1 }])
  expect(desk.sent.map((one) => one.errand)).toEqual(["resolve", "repair"])
  expect(sh(remote, "show", "main:app.txt")).toBe("theirs and ours")
  expect(sh(remote, "log", "--format=%s", "main").split("\n")).toEqual(["Change the header", "landed", "first"])
  expect(reread(desk.board, ticket)).toMatchObject({ status: "done", cost: 1 })
  expect([desk.stops, github.asked("pr merge")]).toEqual([[], 1])

  // The project's own checkout was never touched, and only the ticket's worktree is left.
  expect([sh(clone, "branch", "--show-current"), sh(clone, "status", "--porcelain")]).toEqual(["main", ""])
  expect(readdirSync(join(on.state, "scratch"))).toEqual([])

  // Kept while it may still be looked at, gone a month later.
  const cleaning = { ...desk, claimed: new Set<string>(), live: () => [] }
  await tidy(cleaning, { now: true })
  expect(existsSync(worktree)).toBe(true)
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 30 * DAY })
  onTestFinished(() => {
    vi.useRealTimers()
  })
  expect(await tidy(cleaning, { now: true })).toMatchObject({ removed: [worktree] })
  expect(existsSync(worktree)).toBe(false)
  expect(sh(clone, "worktree", "list").split("\n")).toHaveLength(1)
})
