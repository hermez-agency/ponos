/**
 * The daemon as a process of its own, killed, restarted and doubled: whatever becomes of it,
 * a session under way is carried to its pull request, by one session and one alone.
 */

import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { endedRunsOf } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { tell } from "../src/control.ts"
import { bench, type Bench, coded, daemonProcess, pulls, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"
import { sh } from "./support.ts"

vi.setConfig({ testTimeout: 60_000 })

/** A code ticket whose session waits for `go`, under a daemon of its own. */
async function underWay() {
  const at = bench({ play: { ...coded(), until: "go" } })
  const ticket = at.ticket("Add a file")
  const first = daemonProcess(at)
  await until(() => existsSync(join(at.on.root, "ready")))
  return { at, ticket, first }
}

/** One pull request holding one commit, by one session, in one run. */
async function carriedOnce(at: Bench, ticket: ReturnType<Bench["ticket"]>) {
  // Written last, once the ticket has moved.
  await until(() => endedRunsOf(at.board, ticket.id).length > 0)
  expect(sessions(at)).toBe(1)
  expect(pulls(at)).toHaveLength(1)
  expect(sh(at.remote, "log", "--format=%s", `main..${pulls(at)[0]?.branch}`)).toBe("Add new.txt")
  expect(at.now(ticket).pull_request).not.toBe("")
  expect(endedRunsOf(at.board, ticket.id).map((run) => run.status)).toEqual(["done"])
}

test("a daemon killed under a session is started again, and carries that session to its pull request", async () => {
  const { at, ticket, first } = await underWay()
  await first.kill("SIGKILL")
  expect(at.now(ticket).status).toBe("progress")
  const second = daemonProcess(at)
  await until(() => second.log().includes("taken back"))
  at.go()
  await until(() => at.now(ticket).status === "review")
  await carriedOnce(at, ticket)
})

test("a session that ends while no daemon runs is delivered by the next one", async () => {
  const { at, ticket, first } = await underWay()
  expect(await first.kill("SIGTERM")).toBe(0)
  expect(at.now(ticket).status).toBe("progress")
  at.go()
  const ended = () => readdirSync(join(at.on.state, "logs")).some((name) => name.endsWith(".code"))
  await until(ended)
  daemonProcess(at)
  await until(() => at.now(ticket).status === "review")
  await carriedOnce(at, ticket)
})

test("asked to restart by its socket, it becomes itself again in the same process, its session going on", async () => {
  const { at, ticket, first } = await underWay()
  expect(await tell(join(at.on.state, "daemon.sock"), "reload")).toBe(true)
  await until(() => first.log().includes("taken back"))
  at.go()
  await until(() => at.now(ticket).status === "review")
  await carriedOnce(at, ticket)
  expect(first.log().match(new RegExp(`pid ${first.pid},`, "g"))).toHaveLength(2)
})

test("a second daemon on the same board leaves it to the first", async () => {
  const { at, ticket, first } = await underWay()
  const second = daemonProcess(at)
  expect(await second.gone).toBe(0)
  expect(second.log()).toContain("this one leaves it there")
  at.go()
  await until(() => at.now(ticket).status === "review")
  await carriedOnce(at, ticket)
  expect(await first.kill("SIGTERM")).toBe(0)
})

