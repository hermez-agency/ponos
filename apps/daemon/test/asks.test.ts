/** What the console asks of the daemon about one ticket: its branch, a start now, a step to start again from, a word. */

import { join } from "node:path"

import { shortId } from "@ponos/core"
import { installing, NotFound, Run } from "@ponos/db"
import { expect, test } from "vitest"

import { consoleAsks } from "../src/asks.ts"
import { NotNow } from "../src/control.ts"
import { bench, serving } from "./bench.ts"
import { sh } from "./support.ts"
import { becomes, held, opened, statusOf, writing } from "./scheduler-support.ts"

test("the branch a ticket left is found by its short id in its project's clone, and nowhere else", async () => {
  const at = bench()
  const asks = consoleAsks(() => at.run, () => {})
  const ticket = at.ticket("Rename the page", { status: "review" })
  expect(await asks["branch"]?.({ ticket: ticket.id })).toEqual({ branch: "" })
  sh(at.clone, "branch", `ticket/an-older-title-${shortId(ticket.id)}`)
  expect(await asks["branch"]?.({ ticket: ticket.id })).toEqual({ branch: `ticket/an-older-title-${shortId(ticket.id)}` })
  const alone = at.ticket("Without a project", { project: "" })
  for (const id of [alone.id, "0".repeat(32)]) expect(await asks["branch"]?.({ ticket: id })).toEqual({ branch: "" })
})

test("a step no session can start from is refused, a run nobody has is not there", async () => {
  const at = bench()
  const asks = consoleAsks(() => at.run, () => {})
  const ticket = at.ticket("One", { status: "blocked" })
  const run = Run.start(at.board, { ticket: ticket.id }, { describe: () => [] })
  await expect(asks["fork"]?.({ run: run.id, position: 1 })).rejects.toBeInstanceOf(NotNow)
  await expect(asks["fork"]?.({ run: 999, position: 1 })).rejects.toBeInstanceOf(NotFound)
  expect(await asks["message"]?.({ ticket: ticket.id, text: "Hello", comment: "Hello" }), "no session runs").toEqual({ reached: false })
})

test("a ticket run now starts at once, and one that cannot is told why", async () => {
  const at = opened({ play: held("First") })
  const [first, gone] = [writing(at, "First", { status: "draft" }), writing(at, "Gone", { status: "cancelled" })]
  const { signals } = serving(at)
  const asks = consoleAsks(() => at.run, () => signals.nudge())
  expect(await asks["launch"]?.({ ticket: first.id, force: false })).toMatchObject({ status: "started" })
  await becomes(at, first, "progress")
  expect(await asks["launch"]?.({ ticket: gone.id, force: false })).toMatchObject({ status: "refused" })
  expect(statusOf(at, gone)).toBe("cancelled")
  at.go("First")
  await becomes(at, first, "done")
})

test("a project's clone is found by its folder or by its repository, and a folder says its origin", async () => {
  const at = bench()
  const asks = consoleAsks(() => at.run, () => {})
  expect(await asks["project/where"]?.({ path: at.clone })).toEqual({ path: at.clone })
  expect(await asks["project/where"]?.({ github: "https://github.com/nobody/nothing" })).toEqual({ path: "" })
  expect(await asks["project/origin"]?.({ folder: at.clone })).toEqual({ origin: sh(at.clone, "remote", "get-url", "origin").trim() })
  expect(await asks["project/origin"]?.({ folder: join(at.on.root, "nowhere") })).toEqual({ origin: "" })
})

test("worktrees are dropped by the short ids of their tickets, and nothing else names any", async () => {
  const at = bench()
  const asks = consoleAsks(() => at.run, () => {})
  expect(await asks["project/worktrees"]?.({ tickets: ["1a2b3c4d"] })).toEqual({ removed: [], kept: [] })
  expect(await asks["project/worktrees"]?.({ tickets: "everything" }), "a list, or nothing").toEqual({ removed: [], kept: [] })
})

test("the subscription nobody could read has no window", async () => {
  const at = bench()
  const asks = consoleAsks(() => at.run, () => {})
  expect(await asks["usage"]?.({})).toEqual({ windows: [], readAt: 0, lastRead: 0 })
})

test("an update asked for while another is being installed waits, and a checkout has none", async () => {
  const at = bench()
  const asks = consoleAsks(() => at.run, () => {})
  const other = installing(at.on.state)
  await expect(asks["update/install"]?.({ channel: "release" })).rejects.toBeInstanceOf(NotNow)
  other.release()
  expect(await asks["update/look"]?.({ channel: "release" })).toMatchObject({ latest: "", reason: expect.stringMatching(/./) })
  expect(await asks["update/install"]?.({ channel: "release" })).toMatchObject({ error: expect.stringMatching(/./), left: [] })
})
