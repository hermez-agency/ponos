/** How a ticket worked outside a repository ends when something is missing — `test_execution.py`. */

import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { Skills } from "@ponos/db"
import { expect, test } from "vitest"

import { pass } from "../src/pass.ts"
import { bench, type Bench, sessions } from "./bench.ts"
import { isThere, until } from "./fake-claude.ts"
import { commit, sh } from "./support.ts"

const WRITTEN = { writes: { "ANSWER.md": "The text.\n" }, answer: "RESULT: ok — written" }
const said = (at: Bench): string => at.said.join("\n")

/** The board refuses that write of any ticket. */
const refusing = ({ board }: Bench, column: string) =>
  board.client.exec(`CREATE TRIGGER refused BEFORE UPDATE OF ${column} ON tickets WHEN NEW.${column} <> '' BEGIN SELECT RAISE(ABORT, 'not that one'); END`)

test("a text that was never written blocks its ticket, and its folder is removed unless kept", async () => {
  for (const keep of [true, false]) {
    const at = bench({ play: { answer: "I read a lot." }, runner: { keep_worktree_on_failure: keep } })
    const ticket = at.ticket("Write it", { kind: "writing" })
    await pass(at.run)
    expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.no-answer" })
    // Asked for once, in the same conversation, and by nobody after that.
    expect(sessions(at)).toBe(2)
    const folder = at.claude.seen()[0]?.cwd ?? ""
    expect(existsSync(folder)).toBe(keep)
    expect(at.comments(ticket).includes(folder)).toBe(keep)
  }
})

test("a session that forgot its answer is picked up once to write it", async () => {
  const at = bench({ play: { answer: "I read a lot.", cases: [{ when: "You stopped without writing your report", ...WRITTEN }] } })
  const ticket = at.ticket("Write it", { kind: "writing" })
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "done", result: "The text.", cost: 0.5 })
  expect(at.claude.seen()[1]?.args).toContain("--resume")
})

test("a session that cannot start fails its ticket, whatever its type", async () => {
  const at = bench({ play: WRITTEN, runner: { document_prompt_file: "/nowhere/prompt.md" } })
  const ticket = at.ticket("Write it", { kind: "writing" })
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "session.not-started" })
  expect(sessions(at)).toBe(0)
})

test("an answer the board refuses fails its ticket, and says where it still is", async () => {
  const at = bench({ play: WRITTEN })
  const ticket = at.ticket("Write it", { kind: "writing" })
  refusing(at, "result")
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "blocked", block: "board.write-failed" })
  const file = join(at.claude.seen()[0]?.cwd ?? "", "ANSWER.md")
  expect(at.comments(ticket)).toContain(file)
  expect(existsSync(file)).toBe(true)
})

test("what it commits in the project's clone is listed on the ticket, and pushed nowhere", async () => {
  const at = bench({ play: { ...WRITTEN, waits: "go" } })
  const ticket = at.ticket("Write it", { kind: "writing" })
  const passing = pass(at.run)
  await until(() => isThere(at.on, "ready"))
  // `git log --since` counts in whole seconds.
  await new Promise((later) => setTimeout(later, 1000))
  sh(at.clone, "checkout", "-q", "-b", "posts")
  commit(at.clone, { "posts/june.md": "June.\n" })
  at.go()
  await passing
  expect(at.now(ticket).status).toBe("done")
  expect(`${at.now(ticket).result}\n${at.comments(ticket)}`).toContain("`posts/june.md`")
  expect(at.now(ticket).result).toContain("`posts`")
  expect(sh(at.remote, "branch", "--list")).toBe("* main")
})

test("a mission that says to deliver by pull request may, and the one it opened is reviewed", async () => {
  const url = "https://github.com/x/y/pull/7"
  const opened = [
    { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "gh pr create --fill" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: `${url}\n` }] } },
  ]
  const at = bench({ play: { ...WRITTEN, events: opened } })
  const ticket = at.ticket("Write it", { kind: "writing", mission: "Write it.\n\ndeliver: pull_request" })
  await pass(at.run)
  expect(at.now(ticket)).toMatchObject({ status: "review", pull_request: url })
  expect(at.comments(ticket)).toContain(url)
})

test("made code once, a ticket put back to a text is not made code again", async () => {
  const at = bench({ play: { answer: "KIND: code\nRESULT: blocked — it is a change in the repository" } })
  const ticket = at.ticket("Fix the button", { kind: "writing" })
  await pass(at.run, { limit: 1 })
  expect(at.now(ticket).kind).toBe("code")
  at.set(ticket, { kind: "writing", status: "ready" })
  await pass(at.run, { limit: 1 })
  expect(at.now(ticket)).toMatchObject({ kind: "writing", status: "blocked" })
  expect(said(at)).toContain("already switched once, not again")
})

test("a skill of its project is placed where a text is worked, one switched off is not", async () => {
  const at = bench({ play: { answer: "I read a lot." } })
  const skills = new Skills(at.board)
  skills.create({ name: "ton", description: "Le ton.", body: "x\n" })
  skills.create({ name: "eteinte", description: "Non.", body: "x\n", enabled: false })
  at.ticket("Write it", { kind: "writing" })
  await pass(at.run)
  expect(readdirSync(join(at.claude.seen()[0]?.cwd ?? "", ".claude/skills"))).toEqual(["ton"])
})

test("a change asked on a result is in the prompt, with the version it is about", async () => {
  const at = bench({ play: WRITTEN })
  const ticket = at.ticket("Write it", { kind: "writing" })
  await pass(at.run)
  at.run.ledger.comment(ticket.id, "Shorter, please.")
  at.set(ticket, { status: "ready" })
  await pass(at.run)
  expect(at.claude.seen()[1]?.prompt).toContain("The text.")
  expect(at.claude.seen()[1]?.prompt).toContain("Shorter, please.")
})
