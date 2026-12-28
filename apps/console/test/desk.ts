/**
 * A home, and what is asked of the Ponos on it: what each answer says and what it leaves in
 * the database is held to a snapshot — see kept.ts.
 */

import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { expect } from "vitest"

import type { Tooled } from "./asking.ts"
import { expectKept } from "./kept.ts"
import { expectShaped } from "./shaped.ts"
import { type Answer, ask, type Asked, builtConsole, type Home, KNOWN } from "./support.ts"

/**
 * The memories and the files by number: they come the latest first, to the second, and two
 * written within one are in no particular order. Theirs is `contract.test.ts`'s.
 */
function numbered(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return body
  const sorted = Object.entries(body).map(([key, value]) => {
    const rows: { id: number }[] | null = ["memories", "files"].includes(key) && Array.isArray(value) ? value : null
    return [key, rows ? rows.toSorted((one, other) => one.id - other.id) : value]
  })
  return Array.isArray(body) ? body : Object.fromEntries(sorted)
}

/** A project's settings without why Ponos's browser cannot start here: that is this machine's. */
function browsing(body: unknown): unknown {
  if (typeof body !== "object" || body === null || !("browser" in body) || typeof body.browser !== "object") return body
  return { ...body, browser: { ...body.browser, missing: "" } }
}

/** What of an answer has to be the same: a wait is said, and how long is its own. */
function wire({ status, headers, body }: Answer) {
  return { status, type: headers["content-type"], waits: "retry-after" in headers, body: browsing(numbered(body)) }
}

/** A home, and what is kept of what is said there. */
export class Desk {
  readonly home: Home

  constructor(home: Home) {
    this.home = home
  }

  expectKept(value: unknown, about: string): void {
    expectKept(value, about, [this.home], KNOWN)
  }

  /** Every row of a table, in the order it was written. */
  rows(table: string): Record<string, unknown>[] {
    const board = new DatabaseSync(join(this.home.state, "ponos.db"), { readOnly: true })
    try {
      return board.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map((row) => ({ ...row }))
    } finally {
      board.close()
    }
  }

  /** Every table holds the rows it held. */
  expectKeptTables(...but: string[]): void {
    const names = this.rows("sqlite_master").flatMap(({ type, name, sql }) =>
      type === "table" && !String(sql).includes("VIRTUAL") ? [String(name)] : [],
    )
    for (const table of names.filter((name) => !name.startsWith("sqlite_") && !but.includes(name))) this.expectKept(this.rows(table), table)
  }
}

/** A console on that home, and the headers it is asked with. */
export class Served extends Desk {
  readonly address: string
  readonly #headers: Record<string, string>

  private constructor(home: Home, address: string, headers: Record<string, string>) {
    super(home)
    this.address = address
    this.#headers = headers
  }

  /** `beside` starts what stands beside the console, a daemon. */
  static async on(at: Home, headers: Record<string, string>, beside?: (at: Home) => Promise<unknown>): Promise<Served> {
    await beside?.(at)
    return new Served(at, await builtConsole(at), headers)
  }

  async ask(method: string, path: string, asked: Asked = {}, status = 200): Promise<Answer> {
    const answer = await ask(this.address, method, path, { ...asked, headers: { ...this.#headers, ...asked.headers } })
    const about = `${method} ${path}`
    expect(answer.status, `${about}: ${JSON.stringify(answer.body)}`).toBe(status)
    this.expectKept(wire(answer), about)
    expectShaped(method, path, answer)
    return answer
  }

  /** A tool of the MCP server, with the key of a client; what it answers, and whether it refuses. */
  async tool(key: string, name: string, args: Record<string, unknown> = {}, refused = false): Promise<Tooled> {
    const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }
    const answer = await this.ask("POST", "/mcp", { headers: { Authorization: `Bearer ${key}` }, body })
    const { result } = answer.body as { result: Tooled }
    expect(result.isError, `${name}: ${result.content[0]?.text}`).toBe(refused)
    return result
  }

  post(path: string, body: unknown = {}, status = 200): Promise<Answer> {
    return this.ask("POST", path, { body }, status)
  }
}

/** What a `claude` was started with, and told. */
export interface ToldSession {
  args: string[]
  prompt: string
}

/**
 * A `claude` that plays: it files its session where the real one does, says a sentence, calls a
 * tool, answers. Told to wait, it does until its folder holds `go`, or until it is ended.
 */
const CLAUDE = String.raw`
const { appendFileSync, existsSync, mkdirSync, readFileSync } = require("node:fs")
const { join } = require("node:path")
const args = process.argv.slice(2)
if (args[0] === "--version") { console.log("2.1.0 (Claude Code)"); process.exit(0) }
if (args[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0) }
const prompt = readFileSync(0, "utf8")
const { HOME } = process.env
appendFileSync(join(HOME, "asked.jsonl"), JSON.stringify({ args, prompt }) + "\n")
const after = (name) => args.includes(name) ? args[args.indexOf(name) + 1] : ""
const session = after("--session-id") || after("--resume")
const say = (event) => console.log(JSON.stringify(event))
const answer = (result, cost) => say({ type: "result", subtype: "success", result, session_id: session, total_cost_usd: cost, num_turns: 1 })
if (prompt.startsWith("Give a title")) { answer("Titre : « Compter les tickets. »", 0.001); process.exit(0) }
const folder = join(HOME, ".claude", "projects", "-work")
mkdirSync(folder, { recursive: true })
const file = join(folder, session + ".jsonl")
const before = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).length : 0
const uuid = (n) => "m-" + (before + n)
appendFileSync(file, JSON.stringify({ type: "user", uuid: uuid(1), parentUuid: before ? uuid(0) : null, message: { role: "user", content: prompt } }) + "\n")
appendFileSync(file, JSON.stringify({ type: "assistant", uuid: uuid(2), parentUuid: uuid(1), message: {} }) + "\n")
const content = (...blocks) => ({ type: "assistant", message: { content: blocks } })
say(content({ type: "text", text: "Je lis le tableau." }, { type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "ponos list" } }))
say({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "13 tickets — « prêts »" }] } })
const end = () => {
  if (prompt.endsWith("échoue")) { process.stderr.write("overloaded\n"); process.exit(1) }
  say(content({ type: "text", text: "Treize." }))
  answer("Treize.", 0.01234)
}
if (!prompt.endsWith("attends")) end()
else setInterval(() => { if (existsSync(join(HOME, "go"))) { end(); process.exit(0) } }, 20)
`

const homeOf = ({ environment }: Home): string => environment["HOME"] ?? ""

/** Give that home a `claude` that plays, and the daemon that starts it; `over` takes them away. */
export async function answering({ home }: Desk): Promise<{ over: () => void }> {
  const script = join(home.environment["PATH"] ?? "", "claude")
  writeFileSync(script, `#!${process.execPath}\n${CLAUDE}`, { mode: 0o755 })
  const daemon = spawn(process.execPath, [join(import.meta.dirname, "daemon_side.ts")], {
    env: home.environment,
    stdio: ["ignore", "pipe", "inherit"],
  })
  const [said] = await Promise.race([once(daemon.stdout, "data"), once(daemon, "exit")])
  if (!(said instanceof Buffer)) throw new Error("the daemon stopped before it listened")
  const over = () => {
    daemon.kill()
    rmSync(script)
  }
  return { over }
}

/** Let the sessions that wait go on, or hold the next ones again. */
export function letGo({ home }: Desk, on = true): void {
  const go = join(homeOf(home), "go")
  if (on) writeFileSync(go, "")
  else rmSync(go, { force: true })
}

/** Every session started so far. */
export function told(at: Home): ToldSession[] {
  const file = join(homeOf(at), "asked.jsonl")
  const said = existsSync(file) ? readFileSync(file, "utf8") : ""
  return said.split("\n").filter(Boolean).map((line): ToldSession => JSON.parse(line))
}
