/** How a ticket of code ends when its session, its branch or GitHub does not go the usual way — `test_execution.py`. */

import { existsSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

import { Skills } from "@ponos/db"
import { describe, expect, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { requestStop } from "../src/stopping.ts"
import { bench, type Bench, coded, pulls, sessions } from "./bench.ts"
import { isThere, until } from "./fake-claude.ts"
import { executable, land, sh } from "./support.ts"

const worktrees = ({ on }: Bench): string[] => (existsSync(join(on.state, "worktrees")) ? readdirSync(join(on.state, "worktrees")) : [])
const said = (at: Bench): string => at.said.join("\n")
/** What the remote answers to every push. */
const refusing = (at: Bench, line: string) => executable(join(at.remote, "hooks", "pre-receive"), `#!/bin/sh\necho "${line}" >&2\nexit 1\n`)

/** A pass, and what a case does while its session is at work. */
async function during(at: Bench, work: () => void) {
  const passing = pass(at.run)
  await until(() => isThere(at.on, "ready"))
  work()
  at.go()
  return passing
}

// -- what the session leaves ---------------------------------------------------------

test("a branch delivered without a result says so on its ticket", async () => {
  const at = bench({ play: { ...coded(), answer: "RESULT: ok — done" } })
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "review", result: "" })
  expect(at.comments(ticket)).toContain(at.run.voice.say("no-result"))
})

test("a failed ticket's worktree is removed unless asked to keep it", async () => {
  const at = bench({ play: { answer: "RESULT: blocked — which one?" }, runner: { keep_worktree_on_failure: false } })
  const ticket = at.ticket("Choose")
  await pass(at.run)
  expect(at.now(ticket).status).toBe("blocked")
  expect(worktrees(at)).toEqual([])
})

test("a commit or a change is a report: nothing is asked again", async () => {
  for (const play of [{ ...coded(), answer: "I am done here." }, { writes: { "a.txt": "a\n" }, answer: "I am done here." }]) {
    const at = bench({ play })
    at.ticket("Add a file")
    await pass(at.run)
    expect(sessions(at)).toBe(1)
  }
})

test("a report is asked for under the same guards, once in a ticket's life", async () => {
  const at = bench({ play: { answer: "I looked around." } })
  const ticket = at.ticket("Look at it")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.no-commit" })
  const settings = at.claude.seen().map(({ args }) => args[args.indexOf("--settings") + 1])
  expect(settings).toHaveLength(2)
  for (const one of settings) expect(one).toContain("PreToolUse")
  at.set(ticket, { status: "ready" })
  await pass(at.run)
  expect(sessions(at)).toBe(3)
  expect(said(at)).toContain("was already asked for one once")
})

test("past the limit of a ticket its session stops, and the ticket says which and what it cost", async () => {
  const over = { type: "result", subtype: "error_max_budget_usd", is_error: true, total_cost_usd: 0.21 }
  const at = bench({ play: { events: [over], code: 1 }, text: "[budget]\nper_ticket_usd = 0.2\n" })
  const ticket = at.ticket("Spend")
  await pass(at.run)
  expect(at.claude.seen()[0]?.args.join(" ")).toContain("--max-budget-usd 0.20")
  expect(at.now(ticket)).toMatchObject({ status: "blocked", cost: 0.21 })
  expect(at.now(ticket).block).toContain("budget")
})

test("a run says the effort it was started with, and keeps its steps to itself", async () => {
  const step = { type: "assistant", message: { content: [{ type: "text", text: "A step nobody reads on the page." }] } }
  const at = bench({ play: { ...coded(), events: [step] } })
  const ticket = at.ticket("Add a file", { effort: "high" })
  await pass(at.run)
  expect(at.board.client.prepare("SELECT effort FROM runs").all()).toEqual([{ effort: "high" }])
  expect(JSON.stringify([at.now(ticket).journal, at.now(ticket).result, at.comments(ticket)])).not.toContain("A step nobody")
  const steps = at.board.client.prepare("SELECT count(*) AS n FROM steps WHERE text LIKE 'A step nobody%'").get()
  expect(steps).toEqual({ n: 1 })
})

// -- killed, cut, lost ----------------------------------------------------------------

test("a session killed from outside says by what, and asks to be run again", async () => {
  const at = bench({ play: { killed: "SIGKILL" } })
  const ticket = at.ticket("Die")
  await pass(at.run)
  expect(at.comments(ticket)).toContain("SIGKILL")
  expect(at.comments(ticket)).toContain(at.run.voice.say("session-killed-question"))
})

test("one asked to stop during the pause before its second try is not tried again", async () => {
  const at = bench({ play: { killed: "SIGKILL" }, runner: { relaunch_delay_seconds: 1 } })
  const ticket = at.ticket("Stop")
  const passing = pass(at.run)
  await until(() => said(at).includes("one more try"))
  requestStop(ticket.id, "pause")
  expect(await passing).toMatchObject([{ status: "stopped", reason: "pause" }])
  expect(sessions(at)).toBe(1)
  expect(at.now(ticket).status).toBe("progress")
})

test("a stream cut while the network is down is a death; with the network there it is a crash", async () => {
  for (const answers of [false, true]) {
    const at = bench({ play: { stderr: "stream closed", code: 1 }, reachable: () => Promise.resolve(answers) })
    const ticket = at.ticket("Cut")
    await pass(at.run)
    expect(said(at).includes("one more try")).toBe(!answers)
    expect(at.now(ticket).status).toBe("blocked")
    expect(at.comments(ticket).includes(at.run.voice.say("session-killed-question"))).toBe(!answers)
  }
})

test("a session that ended by itself is never asked about the network", async () => {
  const asked = vi.fn(() => Promise.resolve(true))
  const at = bench({ play: coded(), reachable: asked })
  at.ticket("Add a file")
  await pass(at.run)
  expect(asked).not.toHaveBeenCalled()
})

test("a conversation Claude no longer has starts afresh, on a log of its own", async () => {
  const at = bench({ play: { killed: "SIGKILL", cases: [{ when: "never", answer: "" }] } })
  const ticket = at.ticket("Come back")
  const limit = `Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`
  at.claude.play({ events: [{ type: "result", subtype: "success", is_error: true, result: limit }], code: 1 })
  at.run.config.runner.wait_for_credits = true
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "ready", waiting: true })
  at.run.waits.release("spent")
  at.claude.play({ ...coded(), cases: [{ when: "Carry on", stderr: "No conversation found with session ID: x", code: 1 }] })
  await pass(at.run)
  const starts = at.claude.seen().map(({ args }) => args.includes("--resume"))
  expect(starts.slice(0, 2)).toEqual([false, true])
  expect(at.now(ticket).status).toBe("review")
})

// -- the branch ---------------------------------------------------------------------

describe("a base that moved while the session worked", () => {
  test("in conflict is said, and the branch goes out as it was written", async () => {
    const at = bench({ files: { "app.txt": "one\n" }, play: { ...coded("app.txt", "ours\n"), waits: "go" } })
    const ticket = at.ticket("Change it")
    await during(at, () => void land(at.on, { "app.txt": "theirs\n" }))
    expect(at.now(ticket).status).toBe("review")
    expect(said(at)).toContain("not replayed onto origin/main")
    expect(sh(at.remote, "show", `${pulls(at)[0]?.branch}:app.txt`)).toBe("ours")
  })

  test("is left alone where rebasing is off", async () => {
    const at = bench({ play: { ...coded(), waits: "go" }, runner: { rebase: false } })
    at.ticket("Add a file")
    let landed = ""
    await during(at, () => void (landed = land(at.on, { "other.txt": "theirs\n" })))
    const branch = pulls(at)[0]?.branch ?? ""
    expect(sh(at.remote, "merge-base", "main", branch)).not.toBe(landed)
  })
})

test("a push the remote refuses fails the ticket and keeps the branch", async () => {
  const at = bench({ play: coded() })
  refusing(at, "protected branch")
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "merge.push-refused" })
  expect(at.comments(ticket)).toContain("protected branch")
  expect(sh(at.clone, "branch", "--list", "ticket/*")).not.toBe("")
  expect(pulls(at)).toEqual([])
})

test("a push that never reached the remote is no refusal", async () => {
  const at = bench({ play: coded(), reachable: () => Promise.resolve(false) })
  refusing(at, "Could not resolve host: github.com")
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  expect(at.now(ticket).block).not.toBe("merge.push-refused")
  expect(at.comments(ticket)).not.toContain(at.run.voice.say("push-refused"))
})

test("a pull request that cannot be opened is said on the ticket", async () => {
  const at = bench({ play: coded(), github: { offline: true } })
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "done", pull_request: "" })
  expect(at.comments(ticket)).toContain("error connecting to api.github.com")
})

// -- what it is given -----------------------------------------------------------------

test("the setup that ran is told, and a secret it printed is masked", async () => {
  vi.stubEnv("MY_KEY", "s3cr3t-value-of-mine")
  const at = bench({ play: coded() })
  at.run.settings.setVault(at.site, "Site", { TOKEN: "env:MY_KEY", GONE: "env:NOBODY_SET_IT" })
  at.run.settings.setSetup(at.site, "Site", "true")
  at.ticket("Add a file")
  await pass(at.run)
  expect(at.claude.seen()[0]?.prompt).toContain(at.run.voice.say("setup-done", { command: "true" }))
  expect(said(at)).toContain("! secret not read: GONE")
  at.run.settings.setSetup(at.site, "Site", 'echo "with $TOKEN"; exit 4')
  const refused = at.ticket("Add another")
  await pass(at.run)
  expect(at.now(refused).block).toBe("worktree.setup-failed")
  expect(at.comments(refused)).toContain("with ")
  expect(at.comments(refused)).not.toContain("s3cr3t")
})

test("AGENTS.md is what the session reads, a skill is placed, and neither trace is pushed", async () => {
  const at = bench({ files: { "AGENTS.md": "# Rules\n" }, play: coded() })
  new Skills(at.board).create({ name: "revue", description: "Relire.", body: "x\n", scope: [at.site] })
  at.ticket("Add a file")
  await pass(at.run)
  expect(said(at)).toContain("CLAUDE.md pointing to AGENTS.md")
  expect(said(at)).toContain("revue")
  expect(sh(at.remote, "ls-tree", "-r", "--name-only", pulls(at)[0]?.branch ?? "").split("\n")).toEqual(["AGENTS.md", "new.txt"])
})

test("a ticket run three times has one report, three lines of history, and is not briefed with them", async () => {
  const at = bench({ play: { ...coded(), answer: "<result>\nFirst.\n</result>\n\nRESULT: ok — the first way" } })
  const ticket = at.ticket("Add a file")
  await pass(at.run)
  for (const word of ["second", "third"]) {
    at.claude.play({ ...coded("new.txt", `${word}\n`), answer: `<result>\n${word}.\n</result>\n\nRESULT: ok — the ${word} way` })
    at.set(ticket, { status: "ready" })
    await pass(at.run)
  }
  const { journal, mission } = at.now(ticket)
  expect(mission).toBe("Do it: Add a file.")
  expect(journal.split("\n").filter((line) => /^- \d{4}-/.test(line))).toHaveLength(3)
  expect(journal).toContain("the third way")
  expect(at.claude.seen()[2]?.prompt).toContain("second.")
  expect(at.claude.seen()[2]?.prompt).not.toContain("Historique")
})

test("nothing the runner writes can be read by another account", async () => {
  const before = process.umask(0o002)
  try {
    const at = bench({ play: coded(), runner: { self_review: true } })
    at.ticket("Add a file")
    await pass(at.run)
    const logs = join(at.on.state, "logs")
    const names = readdirSync(logs)
    expect(names.length).toBeGreaterThan(2)
    expect(names.filter((name) => (statSync(join(logs, name)).mode & 0o077) !== 0)).toEqual([])
  } finally {
    process.umask(before)
  }
})

// -- several sessions on one ticket ---------------------------------------------------

test("a ticket run three times has one report and three lines of history, and its mission as it was", async () => {
  const at = bench({ play: { writes: { "ANSWER.md": "The text.\n" }, answer: "RESULT: ok — written" } })
  const ticket = at.ticket("Again", { kind: "writing", project: "", mission: "Write the page." })
  for (let run = 0; run < 3; run += 1) {
    at.set(ticket, { status: "ready" })
    await pass(at.run)
  }
  const { journal, mission } = at.now(ticket)
  expect(mission).toBe("Write the page.")
  expect([journal.split("**Result:**").length - 1, journal.match(/^- .* · ✅ written$/gm)?.length]).toEqual([1, 3])
  // The next session is told its mission once, and no earlier report.
  expect(at.claude.seen().at(-1)?.prompt.split("Write the page.")).toHaveLength(2)
})

test("a session killed then taken up again costs what both tries did", async () => {
  const spent = { type: "result", subtype: "success", total_cost_usd: 0.2, num_turns: 3 }
  const at = bench({ play: { killed: "SIGKILL", events: [spent], cases: [{ when: "back", ...coded() }] } })
  const ticket = at.ticket("Survive")
  await pass(at.run)
  const alone = bench({ play: coded() })
  const other = alone.ticket("Survive")
  await pass(alone.run)
  expect(at.now(ticket).status).toBe("review")
  expect(at.now(ticket).cost - alone.now(other).cost).toBeCloseTo(0.2)
})
