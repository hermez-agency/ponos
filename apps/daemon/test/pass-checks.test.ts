/** The CI run here, the review it is told to, and a validation forced: the end of the code road — `functional.py`. */

import { docker } from "@ponos/core/agent"
import { expect, test } from "vitest"

import { pass } from "../src/pass.ts"
import { bench, type BenchOptions, coded, pulls, sessions } from "./bench.ts"
import { isThere, until } from "./fake-claude.ts"
import { fake, land, sh } from "./support.ts"

const REVIEW = "You are reviewing a branch"
const FINE = "REVIEW: ok"
const FOUND = "REVIEW: blocking\n- `app.txt`: a typo"

/** Without one, nothing is waited for on GitHub. */
const WORKFLOW = { "README.md": "one\n", ".github/workflows/ci.yml": "on: pull_request\n" }

/** A project whose CI is red for as long as `app.txt` says « bug ». */
function checked(options: BenchOptions) {
  const at = bench({ ...options, runner: { local_ci: true, local_ci_attempts: 2, ...options.runner } })
  fake(at.on, "docker", [{ when: "info", out: "27.0\n" }, { when: "" }])
  void docker({ fresh: true })
  at.run.settings.setLocalCi(at.site, "Site", { enabled: true, command: "case $(cat app.txt) in *bug*) echo the out''put of the CI; exit 1;; esac" })
  const ran = (how: string) => at.said.filter((line) => line.includes(`local CI ${how} in`)).length
  const review = () => at.claude.seen().find(({ prompt }) => prompt.includes(REVIEW))?.prompt ?? ""
  return { ...at, ran, review }
}

test("a green CI is told to the review, and is not run twice", async () => {
  const at = checked({ runner: { self_review: true }, play: { ...coded("app.txt", "good\n"), cases: [{ when: REVIEW, answer: FINE }] } })
  const ticket = at.ticket("Change it")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect([at.ran("green"), at.ran("red")]).toEqual([1, 0])
  expect(at.review()).toContain("case $(cat app.txt)")
})

test("a red CI is read by the review before the session mends it", async () => {
  const mended = coded("app.txt", "mended\n")
  const at = checked({
    runner: { self_review: true },
    play: { ...coded("app.txt", "a bug\n"), cases: [{ when: "and it failed (attempt", ...mended }, { when: REVIEW, answer: FINE }] },
  })
  const ticket = at.ticket("Change it")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect([at.ran("red"), at.ran("green")]).toEqual([1, 1])
  expect(at.review()).toContain("the output of the CI")
})

test("what the review had changed is checked again", async () => {
  const at = checked({
    runner: { self_review: true },
    play: {
      ...coded("app.txt", "good\n"),
      cases: [{ when: "a review read your diff", ...coded("app.txt", "better\n") }, { when: REVIEW, answer: FOUND }],
    },
  })
  const ticket = at.ticket("Change it")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect(at.ran("green")).toBe(2)
})

test("a CI still red after its attempts blocks the ticket, without a pull request", async () => {
  const at = checked({ play: { ...coded("app.txt", "a bug\n"), cases: [{ when: "and it failed (attempt", ...coded("app.txt", "another bug\n") }] } })
  const ticket = at.ticket("Change it")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "merge.local-ci-failed" })
  expect(pulls(at)).toEqual([])
  expect(at.ran("red")).toBe(2)
  expect(at.comments(ticket)).not.toContain("the output of the CI")
})

test("without Docker the CI is skipped, and the pull request opens", async () => {
  const at = bench({ play: coded(), runner: { local_ci: true } })
  // The last answer is held for a while: asked again, on a machine that has none.
  await docker({ fresh: true })
  at.run.settings.setLocalCi(at.site, "Site", { enabled: true, command: "false" })
  const ticket = at.ticket("Change it")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect(at.said.join("\n")).toContain("local CI skipped: Docker does not answer here")
})

// -- forced ------------------------------------------------------------------------

test.each<[string, NonNullable<BenchOptions["github"]>, string, string]>([
  ["red by its own code", { checks: [{ name: "tests", red: "always" }] }, "review", "tests"],
  ["never started by GitHub", { checks: [{ name: "tests" }], annotation: "The job was not started." }, "review", "not started"],
  [
    "held by the account's billing",
    { checks: [{ name: "tests" }], annotation: "The job was not started because recent account payments have failed." },
    "validated",
    "",
  ],
])("a forced merge %s lands where it can be answered", async (_, github, status, why) => {
  const at = bench({ files: WORKFLOW, play: coded(), github })
  const ticket = at.ticket("Add a file", { validation: "forced" })
  await pass(at.run)
  const { progress, status: now } = at.now(ticket)
  expect(now).toBe(status)
  expect(`${progress}\n${at.comments(ticket)}`).toContain(why)
  expect(pulls(at)[0]?.state).toBe("OPEN")
})

test.each<[string, boolean, Record<string, string>]>([
  ["behind its base", true, { "other.txt": "theirs\n" }],
  ["in conflict with its base", false, { "new.txt": "theirs\n" }],
])("a forced merge %s waits in validated", async (_, strict, landed) => {
  const at = bench({ play: { ...coded(), waits: "go" }, github: { strict } })
  const ticket = at.ticket("Add a file", { validation: "forced" })
  // Landed after the replay of the branch: what GitHub sees when its turn comes.
  at.run.config.runner.fetch = false
  const passing = pass(at.run)
  await until(() => isThere(at.on, "ready"))
  land(at.on, landed)
  at.go()
  await passing
  expect(at.now(ticket).pull_request).not.toBe("")
  expect(at.said.join("\n")).toContain("left validated for the next pass")
})

test("a validation forced never touches a session that failed", async () => {
  const at = bench({ play: { ...coded(), answer: "RESULT: blocked — which name?" } })
  const ticket = at.ticket("Add a file", { validation: "forced" })
  await pass(at.run)
  expect(at.now(ticket).status).toBe("blocked")
  expect(pulls(at)).toEqual([])
  expect([sessions(at), sh(at.remote, "branch", "--list")]).toEqual([1, "* main"])
})
