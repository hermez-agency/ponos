/** What a session comes back with when it is not a branch: nothing, a death, a text, a publication. */

import { readdirSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "vitest"

import { pass } from "../src/pass.ts"
import { bench, coded, pulls, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"

// -- nothing to commit ------------------------------------------------------------

const settled = "<result>\nThe fix is there.\n</result>\n\n"

test.each([
  ["work done outside the repository", "Variable added on Dokploy, service redeployed.\n\nRESULT: ok — redeployed on Dokploy", "done"],
  ["a change that was there already", `${settled}RESULT: ok — already fixed by #12, nothing to change`, "review"],
  ["a change that was not committed", "RESULT: ok — I fixed the file app.py", "blocked"],
])("nothing committed: %s", async (_, answer, status) => {
  const at = bench({ play: { answer } })
  const ticket = at.ticket("Look at it")
  await pass(at.run)
  expect(at.now(ticket).status).toBe(status)
  expect(pulls(at)).toEqual([])
})

test("files changed and left uncommitted block the ticket, and their worktree stays", async () => {
  const at = bench({ play: { writes: { "a.txt": "a\n" }, answer: "RESULT: ok — already fixed, nothing to change" } })
  const ticket = at.ticket("Look at it")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.no-commit" })
  expect(readdirSync(join(at.on.state, "worktrees"))).toHaveLength(1)
})

test("a session that stops without its report is asked for it once, in its own conversation", async () => {
  const at = bench({
    play: { answer: "I looked around.", cases: [{ when: "You stopped without writing your report", answer: "Set on Vercel.\n\nRESULT: ok — set on Vercel" }] },
  })
  const ticket = at.ticket("Set it")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "done", cost: 0.5 })
  const [first, second] = at.claude.seen()
  expect(second?.args[second.args.indexOf("--resume") + 1]).toBe(first?.args[first.args.indexOf("--session-id") + 1])
  expect(sessions(at)).toBe(2)
})

// -- killed ----------------------------------------------------------------------

test("a session killed is picked up once, and its ticket goes on", async () => {
  const at = bench({ play: { killed: "SIGKILL", cases: [{ when: "back", ...coded() }] } })
  const ticket = at.ticket("Survive", { effort: "high" })
  await pass(at.run)
  expect(at.now(ticket).status).toBe("review")
  expect(at.claude.seen().map(({ args }) => args.includes("--resume"))).toEqual([false, true])
  // The effort it was given reaches both.
  expect(at.claude.seen().map(({ args }) => args[args.indexOf("--effort") + 1])).toEqual(["high", "high"])
})

test("killed twice, it is blocked as killed", async () => {
  const at = bench({ play: { killed: "SIGKILL" } })
  const ticket = at.ticket("Die")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.killed" })
  expect(sessions(at)).toBe(2)
})

test("a ticket moved away while its session was dead is not tried again", async () => {
  const at = bench({ play: { killed: "SIGKILL" }, runner: { relaunch_delay_seconds: 1 } })
  const ticket = at.ticket("Leave")
  const passing = pass(at.run)
  await until(() => at.said.some((line) => line.includes("one more try")))
  at.set(ticket, { status: "paused" })
  await passing
  expect(sessions(at)).toBe(1)
})

// -- the texts --------------------------------------------------------------------

test("a publication is prepared, and goes out only once validated", async () => {
  const at = bench({ play: { writes: { "ANSWER.md": "The post.\n" }, answer: "RESULT: ok — prepared" } })
  const ticket = at.ticket("Post it", { kind: "publication" })
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "review", result: "The post." })
  await pass(at.run)
  expect(sessions(at)).toBe(1)
  at.claude.play({ writes: { "ANSWER.md": "Posted.\n" }, answer: "RESULT: ok — posted" })
  at.set(ticket, { status: "validated" })
  await pass(at.run)
  expect(at.now(ticket).status).toBe("done")
  expect(at.claude.seen()[1]?.prompt).toContain("The post.")
  expect(sessions(at)).toBe(2)
})

test("a publication whose validation is forced goes out in the same pass, both sessions paid", async () => {
  const at = bench({ play: { writes: { "ANSWER.md": "The post.\n" }, answer: "RESULT: ok — out" } })
  const ticket = at.ticket("Post it", { kind: "publication", validation: "forced" })
  const done = await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "done", cost: 0.5 })
  expect(done).toMatchObject([{ status: "done", cost_usd: 0.5 }])
})

test("a text its session says is code is made code and run again, once", async () => {
  const at = bench({
    play: { answer: "KIND: code\nRESULT: blocked — it is a change in the repository", cases: [{ when: "git log", ...coded() }] },
  })
  const ticket = at.ticket("Fix the button", { kind: "writing" })
  await pass(at.run)
  const after = at.now(ticket)
  expect(after.kind).toBe("code")
  expect(sessions(at)).toBe(2)
  // As code it says the same thing: it is a question this time, not a third try.
  expect(["blocked", "review"]).toContain(after.status)
})
