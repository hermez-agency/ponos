/** One pass, from a ready ticket to its pull request: the first half of `tests/functional.py`. */

import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { endedRunsOf, lastOutcomes } from "@ponos/db"
import { expect, test } from "vitest"

import { pass } from "../src/pass.ts"
import { bench, coded, pulls, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"
import { land, sh } from "./support.ts"

test("a code ticket comes back as a pull request, its result with the files and the diff", async () => {
  const at = bench({ play: coded() })
  const ticket = at.ticket("Add a file", { subtype: "feature" })
  const [entry] = await pass(at.run)
  const url = Object.keys(at.gh.read().pulls)[0] ?? ""
  expect(entry).toMatchObject({ id: ticket.id, status: "done", pull_request: url, commits: 1 })
  const after = at.now(ticket)
  expect(after).toMatchObject({ status: "review", pull_request: url, agent: at.run.agentLabel })
  expect(after.result).toContain("It is done.")
  expect(after.result).toContain("new.txt")
  expect(at.gh.read().pulls[url]).toMatchObject({ title: "feat: Add a file", base: "main" })
  expect(sh(at.remote, "show", `${at.gh.read().pulls[url]?.branch}:new.txt`)).toBe("ours")
  expect(at.comments(ticket)).toContain(url)
  // Its clone was not touched, its worktree is gone, and one run says it all.
  expect([sh(at.clone, "status", "--porcelain"), sh(at.clone, "branch", "--show-current")]).toEqual(["", "main"])
  expect(readdirSync(join(at.on.state, "worktrees"))).toEqual([])
  expect(endedRunsOf(at.board, ticket.id).map(({ status }) => status)).toEqual(["done"])
  expect(lastOutcomes(at.board).map(({ id }) => id)).toEqual([ticket.id])
})

test("a text is answered on its page, and touches no repository", async () => {
  const at = bench({ play: { writes: { "ANSWER.md": "The text.\n" }, answer: "RESULT: ok — written" } })
  const ticket = at.ticket("Write it", { kind: "writing" })
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "done", result: "The text.", pull_request: "" })
  expect(existsSync(join(at.on.state, "worktrees"))).toBe(false)
})


test("a dry run says what it would do, and does none of it", async () => {
  const at = bench({ dryRun: true })
  const ticket = at.ticket("Add a file")
  expect(await pass(at.run)).toMatchObject([{ id: ticket.id, status: "dry-run" }])
  expect(at.now(ticket)).toMatchObject({ status: "ready", agent: "", session: "" })
  expect([pulls(at), at.comments(ticket)]).toEqual([[], ""])
})

test("one ticket asked for by name is run alone; a cancelled one is not", async () => {
  const at = bench({ play: coded() })
  const [one, other] = [at.ticket("One"), at.ticket("Other")]
  await pass(at.run, { reference: one.id })
  expect([at.now(one).status, at.now(other).status]).toEqual(["review", "ready"])
  at.set(other, { status: "cancelled" })
  expect(await pass(at.run, { reference: other.id })).toEqual([])
  expect(sessions(at)).toBe(1)
})

test("a limit starts that many tickets, the highest priority first, and leaves the others ready", async () => {
  const at = bench({ play: coded() })
  const [low, high] = [at.ticket("Low", { priority: 10 }), at.ticket("High", { priority: 90 })]
  await pass(at.run, { limit: 1 })
  expect([at.now(low).status, at.now(high).status]).toEqual(["ready", "review"])
})

test("a session that fails is told on the ticket, with where its worktree was kept", async () => {
  const at = bench({ play: { stderr: "boom\n", code: 3 } })
  const ticket = at.ticket("Break")
  expect(await pass(at.run)).toMatchObject([{ status: "failed", code: "session.killed" }])
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.killed" })
  expect(at.comments(ticket)).toContain(join(at.on.state, "worktrees"))
  expect(pulls(at)).toEqual([])
})

test("a question blocks the ticket, its cost written; its answer runs it again on the same branch", async () => {
  const ask = "WHY: two pages use it\nCATEGORY: question\nQUESTION: Which one?\nMODE: free\nRESULT: blocked — which page"
  const at = bench({ play: { writes: { "a.txt": "a\n" }, commits: "Half of it", answer: ask } })
  const ticket = at.ticket("Choose")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.question", cost: 0.25 })
  at.claude.play(coded("b.txt"))
  at.set(ticket, { status: "ready" })
  await pass(at.run)
  const [pull] = pulls(at)
  expect(at.now(ticket).status).toBe("review")
  expect(sh(at.remote, "log", "--format=%s", `main..${pull?.branch}`).split("\n")).toEqual(["Add b.txt", "Half of it"])
  expect(at.claude.seen()[1]?.prompt).toContain("This ticket has run before")
})

test("a renamed ticket carries on on the branch it had", async () => {
  const at = bench({ play: { writes: { "a.txt": "a\n" }, commits: "Half", answer: "RESULT: blocked — not yet" } })
  const ticket = at.ticket("First name")
  await pass(at.run)
  at.claude.play(coded("b.txt"))
  at.set(ticket, { status: "ready", title: "Second name" })
  await pass(at.run)
  expect(pulls(at).map(({ branch }) => branch.includes("first-name"))).toEqual([true])
})

test("a branch is replayed on a base that moved under its session", async () => {
  const at = bench({ play: { ...coded(), until: "go" } })
  const ticket = at.ticket("Add a file")
  const passing = pass(at.run)
  await until(() => existsSync(join(at.on.root, "ready")))
  land(at.on, { "theirs.txt": "theirs\n" })
  at.go()
  await passing
  const [pull] = pulls(at)
  expect(sh(at.remote, "log", "--format=%s", String(pull?.branch)).split("\n")).toEqual(["Add new.txt", "landed", "first"])
  expect(at.now(ticket).status).toBe("review")
})
