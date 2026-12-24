/** What stands between a session and what it asks for: the plan, the setup, the CI, the money. */

import { commentTicket } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { bench, coded, DONE, pulls, sessions } from "./bench.ts"
import { fake, sh } from "./support.ts"

// -- before the pull request --------------------------------------------------------

test("a forced validation merges the pull request as soon as it is opened", async () => {
  const at = bench({ play: coded() })
  const ticket = at.ticket("Add a file", { validation: "forced" })
  expect(await pass(at.run)).toMatchObject([{ status: "done", forced: "code" }])
  expect(at.now(ticket).status).toBe("done")
  expect(sh(at.remote, "show", "main:new.txt")).toBe("ours")
})

test("a plan asked for first is proposed without a commit, and carried out after a yes", async () => {
  const plan = "<plan>\n1. Add the file.\n</plan>\n\nRESULT: ok — a plan"
  const at = bench({ play: { answer: plan } })
  const ticket = at.ticket("Add a file", { plan_first: true })
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.question" })
  expect(at.comments(ticket)).toContain("Add the file.")
  expect(at.claude.seen()[0]?.args.join(" ")).toContain("--permission-mode plan")
  at.claude.play(coded())
  commentTicket(at.board, ticket.id, "yes", { author: "Someone" })
  at.set(ticket, { status: "ready" })
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect(at.claude.seen()[1]?.prompt).toContain("Add the file.")
})

test("a setup command that fails costs no session, and asks", async () => {
  const at = bench()
  at.run.settings.setSetup(at.site, "Site", "echo nothing to install; exit 4")
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "worktree.setup-failed" })
  expect(at.comments(ticket)).toContain("nothing to install")
  expect(sessions(at)).toBe(0)
})

test("a branch that commits an agent's files is not pushed", async () => {
  const at = bench({ play: { writes: { "skills-lock.json": "{}" }, answer: DONE } })
  const ticket = at.ticket("Add a skill")
  // Past the exclusion, as `git add -f` does.
  at.claude.play({ writes: { "a.txt": "a" }, commits: "a", answer: DONE })
  at.run.settings.setSetup(at.site, "Site", "echo '{}' > skills-lock.json && git add -f skills-lock.json")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "merge.agent-files" })
  expect(pulls(at)).toEqual([])
})

test("a red local CI is handed back to its session, and the pull request opens once it is green", async () => {
  const at = bench({
    runner: { local_ci: true, local_ci_attempts: 3 },
    play: { ...coded("app.txt", "a bug\n"), cases: [{ when: "and it failed (attempt", ...coded("app.txt", "mended\n") }] },
  })
  fake(at.on, "docker", [{ when: "info", out: "27.0\n" }, { when: "" }])
  at.run.settings.setLocalCi(at.site, "Site", { enabled: true, command: "case $(cat app.txt) in *bug*) exit 1;; esac" })
  const ticket = at.ticket("Change it")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect(sh(at.remote, "show", `${pulls(at)[0]?.branch}:app.txt`)).toBe("mended")
  expect(sessions(at)).toBe(2)
})

test("a self-review reads the branch, and what it finds is fixed before the push", async () => {
  const found = 'VERDICT\n```json\n{"blocking": [{"file": "new.txt", "reason": "a typo"}]}\n```'
  const at = bench({
    runner: { self_review: true },
    play: {
      ...coded(),
      cases: [
        { when: "a review read your diff", ...coded("new.txt", "fixed\n") },
        { when: "You are reviewing a branch", answer: found },
      ],
    },
  })
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect(at.said.join("\n")).toContain("self-review")
})

// -- the money ----------------------------------------------------------------------

test("a spent quota puts the ticket back in ready, ticked, and its session is picked up when it is back", async () => {
  const limit = `Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`
  const at = bench({ runner: { wait_for_credits: true }, play: { events: [{ type: "result", subtype: "success", is_error: true, result: limit }], code: 1 } })
  const [ticket, next] = [at.ticket("First", { priority: 90 }), at.ticket("Second", { priority: 10 })]
  at.run.config.runner.max_concurrent = 1
  expect((await pass(at.run)).map(({ status }) => status)).toEqual(["waiting", "waiting"])
  expect([at.now(ticket), at.now(next)]).toMatchObject([
    { status: "ready", waiting: true },
    { status: "ready", waiting: true, session: "" },
  ])
  expect(sessions(at)).toBe(1)
  at.run.waits.release("spent")
  at.claude.play(coded())
  await pass(at.run, { limit: 1 })
  expect(at.now(ticket)).toMatchObject({ status: "review", waiting: false })
  expect(at.claude.seen()[1]?.args).toContain("--resume")
})

test("past the day's limit nothing new is started", async () => {
  const at = bench({ play: coded(), text: "[budget]\ndaily_usd = 1\n" })
  at.run.spending.spend(2)
  const ticket = at.ticket("Later")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "ready", waiting: true })
  expect(sessions(at)).toBe(0)
})

test("a vault's key reaches the session of its project, and is masked where it is said", async () => {
  const at = bench({ play: { ...coded(), answer: `The key is s3cr3t-value-of-mine.\n\n${DONE}` } })
  vi.stubEnv("MY_KEY", "s3cr3t-value-of-mine")
  const again = at.make()
  again.settings.setVault(at.site, "Site", { TOKEN: "env:MY_KEY" })
  const ticket = at.ticket("Use it")
  await pass(again)
  const [seen] = at.claude.seen()
  expect(seen?.environment["TOKEN"]).toBe("s3cr3t-value-of-mine")
  expect(seen?.prompt).toContain("`TOKEN`")
  expect(seen?.prompt).not.toContain("s3cr3t")
  expect(JSON.stringify([at.now(ticket), at.comments(ticket)])).not.toContain("s3cr3t")
})
