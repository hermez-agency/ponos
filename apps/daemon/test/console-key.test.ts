/** The key a ticket's session is lent to the console: given beside its other servers, and taken back however it ends. */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"

import { followedSessions, OAuth } from "@ponos/db"
import { expect, onTestFinished, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { requestStop } from "../src/stopping.ts"
import { bench, type Bench, type BenchOptions, coded, daemonProcess, sessions } from "./bench.ts"
import { type Seen, until } from "./fake-claude.ts"
import { executable } from "./support.ts"

vi.setConfig({ testTimeout: 60_000 })

/** A bench beside a console that knows the keys of its board, on a port of its own. */
async function beside(options: BenchOptions = {}) {
  let at: Bench | null = null
  const tried: string[] = []
  const console = createServer(({ headers }, answer) => {
    const key = (headers.authorization ?? "").replace("Bearer ", "")
    tried.push(key)
    answer.writeHead(at && new OAuth(at.board).check(key) ? 200 : 401).end("{}")
  })
  await new Promise<void>((up) => void console.listen(0, "127.0.0.1", up))
  onTestFinished(() => void console.close())
  const { port } = console.address() as AddressInfo
  at = bench({ ...options, text: `${options.text ?? ""}\n[web]\nport = ${port}\n` })
  return { at, port, tried }
}

const serverOf = ({ servers }: Seen) => servers["ponos-console"] as { url: string; headers: { Authorization: string } } | undefined
const keyOf = (seen: Seen): string => serverOf(seen)?.headers.Authorization.replace("Bearer ", "") ?? ""
const keyFiles = ({ on }: Bench) => readdirSync(join(on.state, "logs")).filter((name) => name.endsWith(".console.json"))
const lentIn = ({ board }: Bench) => board.read((orm) => orm.all("SELECT id FROM mcp_clients WHERE id LIKE 'ticket-%'"))

/** Every session was given a key of its own, that opens nothing any more and was written nowhere. */
function allTakenBack(at: Bench, count: number): void {
  const seen = at.claude.seen()
  const keys = seen.map(keyOf)
  expect(keys.filter(Boolean)).toHaveLength(count)
  expect(new Set(keys).size).toBe(count)
  expect(keys.map((key) => new OAuth(at.board).check(key))).toEqual(keys.map(() => null))
  expect([lentIn(at), keyFiles(at)]).toEqual([[], []])
  const logs = join(at.on.state, "logs")
  const written = [...readdirSync(logs).map((name) => readFileSync(join(logs, name), "utf8")), ...at.said, ...seen.map(({ prompt }) => prompt)].join("\n")
  for (const key of keys) expect(written).not.toContain(key)
}

test("a session is given the console with a key of its own, told of it, and nothing of it is left", async () => {
  const { at, port, tried } = await beside({ play: { ...coded(), until: "go" } })
  const ticket = at.ticket("Change a workflow")
  const passing = pass(at.run)
  await until(() => sessions(at) === 1)
  const [seen] = at.claude.seen() as [Seen]
  expect(serverOf(seen)?.url).toBe(`http://127.0.0.1:${port}/mcp`)
  expect(new OAuth(at.board).check(keyOf(seen))).toMatchObject({ name: expect.stringMatching(/^Session /), scopes: ["read", "write"], unattended: true })
  expect(tried).toEqual([keyOf(seen)])
  const file = seen.args[seen.args.indexOf("--mcp-config") + 1] ?? ""
  expect(statSync(file).mode & 0o777).toBe(0o600)
  expect(file.startsWith(seen.cwd), "out of the worktree").toBe(false)
  expect(seen.args.join(" ")).not.toContain(keyOf(seen))
  expect(seen.prompt).toContain("`ponos-console` MCP server")
  expect(seen.prompt).toContain("never ask anybody to run `claude mcp login`")
  at.go()
  await passing
  expect(at.now(ticket).status).toBe("review")
  allTakenBack(at, 1)
})

test("beside the browser and the desktop it has", async () => {
  const { at } = await beside({ text: '[computer]\nenabled = true\ntickets = true\nbackground = ["Files"]\n' })
  executable(join(at.on.bin, "cua-driver"), "#!/bin/sh\n")
  Object.assign(at.run, { browserMissing: () => "" })
  at.ticket("Post it", { kind: "external", subtype: "" })
  await pass(at.run)
  expect(Object.keys(at.claude.seen()[0]?.servers ?? {})).toEqual(["ponos-browser", "cua-driver", "ponos-console"])
  allTakenBack(at, sessions(at))
})

test.each([
  ["blocked", { answer: "RESULT: blocked — which one?" }, 1],
  ["failed", { stderr: "overloaded", code: 1 }, 1],
  ["killed, then picked up", { killed: "SIGKILL" }, 2],
  ["asked for its report", { answer: "I looked around." }, 2],
] as const)("a session %s gives its key back", async (_, play, count) => {
  const { at } = await beside({ play })
  at.ticket("Look at it")
  await pass(at.run)
  allTakenBack(at, count)
})

test("a session stopped by somebody gives its key back", async () => {
  const { at } = await beside({ play: { waits: "signal" } })
  const ticket = at.ticket("Look at it")
  const passing = pass(at.run)
  await until(() => sessions(at) === 1)
  requestStop(ticket.id, "pause")
  await passing
  allTakenBack(at, 1)
})

test("a session a restarted daemon takes back keeps its key to its end, and gives it back", async () => {
  const { at } = await beside({ play: { ...coded(), until: "go" } })
  const ticket = at.ticket("Add a file")
  const first = daemonProcess(at)
  await until(() => existsSync(join(at.on.root, "ready")))
  await first.kill("SIGKILL")
  const second = daemonProcess(at)
  await until(() => second.log().includes("taken back"))
  expect(new OAuth(at.board).check(keyOf(at.claude.seen()[0] as Seen))).not.toBeNull()
  at.go()
  await until(() => at.now(ticket).status === "review" && followedSessions(at.board).length === 0 && lentIn(at).length === 0)
  // It is still tidying up: ended before its machine is taken away.
  await second.kill("SIGTERM")
  allTakenBack(at, 1)
})

test("a console that is off, or is another's, costs the session its tools and is said", async () => {
  const off = bench({ play: coded(), text: "[web]\nport = 9\n" })
  const ticket = off.ticket("Add a file")
  await pass(off.run)
  expect(off.now(ticket).status).toBe("review")
  expect(off.said.join("\n")).toMatch(/goes without the tools of Ponos's console: http:\/\/127\.0\.0\.1:9\/mcp does not answer/)
  const [seen] = off.claude.seen() as [Seen]
  expect(seen.args).not.toContain("--mcp-config")
  expect(seen.prompt).not.toContain("ponos-console")
  expect([lentIn(off), keyFiles(off)]).toEqual([[], []])
})
