/**
 * Two homes that were one: the installed console writes on the first, the rewritten one on
 * the second, and what each answered and left in its database is compared.
 *
 * What a write draws — an id, a key, a moment — cannot be the same twice. A drawn value is
 * paired with the other side's the first time the two meet, and has to be the same pair from
 * then on: an id mistaken for another is a difference.
 */

import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { expect } from "vitest"

import type { Tooled } from "./comparing.ts"
import { expectKept } from "./kept.ts"
import { expectShaped } from "./shaped.ts"
import { type Answer, ask, type Asked, builtConsole, type Home, KNOWN, pythonConsole, twin } from "./support.ts"

const MOMENT = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/
/** An id, a digest or a key, alone or within a sentence. */
const DRAWN = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\b[0-9a-f]{12,64}\b|^[0-9a-f]{8}$|^[\w-]{32}$/g
const CLOCK = /\b\d\d:\d\d:\d\d\b/g

export interface Sides<T> {
  python: T
  built: T
}
type Side = keyof Sides<unknown>
/** Something to ask that names what a side drew itself: `of` picks that side's. */
export type Of = <T>(sides: Sides<T>) => T
type Each<T> = T | ((of: Of) => T)

/**
 * The memories and the files by number. They come the latest first, to the second, and two
 * consoles that write a moment apart fall on either side of one: their order is
 * `contract.test.ts`'s, on one board.
 */
function numbered(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return body
  const sorted = Object.entries(body).map(([key, value]) => {
    const rows: { id: number }[] | null = ["memories", "files"].includes(key) && Array.isArray(value) ? value : null
    return [key, rows ? rows.toSorted((one, other) => one.id - other.id) : value]
  })
  return Array.isArray(body) ? body : Object.fromEntries(sorted)
}

/** A project's settings without why Ponos's browser cannot start here: only the daemon says it, and none runs. */
function browsing(body: unknown): unknown {
  if (typeof body !== "object" || body === null || !("browser" in body) || typeof body.browser !== "object") return body
  return { ...body, browser: { ...body.browser, missing: "" } }
}

/** What of an answer has to be the same: a wait is said, and how long is each one's own. */
function wire({ status, headers, body }: Answer) {
  return { status, type: headers["content-type"], waits: "retry-after" in headers, body: browsing(numbered(body)) }
}

/** The two homes, and what tells a difference from a value each drew for itself. */
export class Pair {
  readonly homes: Sides<Home>
  readonly #met = new Map<string, string>()

  constructor(homes: Sides<Home>) {
    this.homes = homes
  }

  expectAlike(built: unknown, python: unknown, about: string): void {
    expect.soft(this.#paired(built, python, "built"), about).toEqual(this.#paired(python, built, "python"))
    expectKept(built, about, [this.homes.built], KNOWN)
  }

  /** `value` with what was drawn named after the Python's, wherever `other` holds its pair. */
  #paired(value: unknown, other: unknown, side: Side): unknown {
    if (typeof value === "string") return this.#text(value, typeof other === "string" ? other : "", side)
    if (Array.isArray(value)) return value.map((one, index) => this.#paired(one, Array.isArray(other) ? other[index] : undefined, side))
    if (typeof value !== "object" || value === null) return value
    const its = typeof other === "object" && other !== null ? (other as Record<string, unknown>) : {}
    return Object.fromEntries(
      Object.entries(value).map(([key, one]) => {
        // How long a turn took is each one's own.
        const took = key === "seconds" && typeof one === "number" && typeof its[key] === "number"
        return [key, took ? "SECONDS" : this.#paired(one, its[key], side)]
      }),
    )
  }

  #text(text: string, other: string, side: Side): unknown {
    if (MOMENT.test(text) && MOMENT.test(other)) return "MOMENT"
    if (/^[[{]/.test(text)) {
      try {
        const [mine, its]: unknown[] = [JSON.parse(text), JSON.parse(other)]
        // Compared as what it says: the Python keeps the keys of some in the order of the alphabet.
        return this.#paired(mine, its, side)
      } catch {
        // Text that only looks like JSON.
      }
    }
    const [mine, its] = [text, other].map((one) => one.match(DRAWN) ?? [])
    if (mine && mine.length === its?.length) {
      for (const [index, one] of mine.entries()) {
        const [python, built] = side === "python" ? [one, its[index]] : [its[index], one]
        if (python && built && python !== built && !this.#met.has(built)) this.#met.set(built, python)
      }
    }
    const { state } = this.homes[side]
    const placed = text.replaceAll(dirname(dirname(state)), "HOME").replace(CLOCK, "CLOCK")
    if (side === "python") return placed
    return [...this.#met].reduce((said, [built, python]) => said.replaceAll(built, python), placed)
  }

  /** Every row of a table, on each side, in the order it was written. */
  rows(table: string): Sides<Record<string, unknown>[]> {
    const read = ({ state }: Home) => {
      const board = new DatabaseSync(join(state, "ponos.db"), { readOnly: true })
      try {
        return board.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map((row) => ({ ...row }))
      } finally {
        board.close()
      }
    }
    return { python: read(this.homes.python), built: read(this.homes.built) }
  }

  /** The two databases hold the same rows. */
  expectSameTables(...but: string[]): void {
    const names = this.rows("sqlite_master").python.flatMap(({ type, name, sql }) =>
      type === "table" && !String(sql).includes("VIRTUAL") ? [String(name)] : [],
    )
    for (const table of names.filter((name) => !name.startsWith("sqlite_") && !but.includes(name))) {
      const { python, built } = this.rows(table)
      this.expectAlike(built, python, table)
    }
  }
}

export class Twins extends Pair {
  readonly #addresses: Sides<string>
  readonly #headers: Record<string, string>

  private constructor(homes: Sides<Home>, addresses: Sides<string>, headers: Record<string, string>) {
    super(homes)
    this.#addresses = addresses
    this.#headers = headers
  }

  /** `beside` starts what stands beside the rewritten console, a daemon, on the home it has. */
  static async of(at: Home, headers: Record<string, string>, beside?: (built: Home) => Promise<unknown>): Promise<Twins> {
    const homes = { python: at, built: twin(at) }
    await beside?.(homes.built)
    const [python, built] = await Promise.all([pythonConsole(homes.python), builtConsole(homes.built)])
    return new Twins(homes, { python, built }, headers)
  }

  address(side: Side): string {
    return this.#addresses[side]
  }

  /** The same request to each; the Python's answer is the one expected. */
  async ask(method: string, path: Each<string>, asked: Each<Asked> = {}, status = 200): Promise<Sides<Answer>> {
    const one = (side: Side) => {
      const of: Of = (sides) => sides[side]
      const said = typeof asked === "function" ? asked(of) : asked
      const headers = { ...this.#headers, ...said.headers }
      return ask(this.#addresses[side], method, typeof path === "function" ? path(of) : path, { ...said, headers })
    }
    const [python, built] = await Promise.all([one("python"), one("built")])
    const about = `${method} ${typeof path === "function" ? path((sides) => sides.python) : path}`
    // Said here too: two consoles that refuse everything answer alike.
    expect(python.status, `${about}: ${JSON.stringify(python.body)}`).toBe(status)
    this.expectAlike(wire(built), wire(python), about)
    expectShaped(method, typeof path === "function" ? path((sides) => sides.built) : path, built)
    return { python, built }
  }

  /** A tool of the MCP server, with the key of a client; what each answers, and whether it refuses. */
  async tool(key: string, name: string, args: Each<Record<string, unknown>> = {}, refused = false): Promise<Sides<Tooled>> {
    const { python, built } = await this.ask("POST", "/mcp", (of) => {
      const given = typeof args === "function" ? args(of) : args
      const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: given } }
      return { headers: { Authorization: `Bearer ${key}` }, body }
    })
    const [theirs, ours] = [python, built].map(({ body }) => (body as { result: Tooled }).result) as [Tooled, Tooled]
    expect(theirs.isError, `${name}: ${theirs.content[0]?.text}`).toBe(refused)
    return { python: theirs, built: ours }
  }

  post(path: Each<string>, body: Each<unknown> = {}, status = 200): Promise<Sides<Answer>> {
    return this.ask("POST", path, typeof body === "function" ? (of) => ({ body: body(of) }) : { body }, status)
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

/** Give both sides a `claude` that plays, and the rewritten one the daemon that starts it; `over` takes them away. */
export async function answering({ homes }: Pair): Promise<{ over: () => void }> {
  const scripts = [homes.python, homes.built].map(({ environment }) => join(environment["PATH"] ?? "", "claude"))
  for (const script of scripts) writeFileSync(script, `#!${process.execPath}\n${CLAUDE}`, { mode: 0o755 })
  const daemon = spawn(process.execPath, [join(import.meta.dirname, "daemon_side.ts")], {
    env: homes.built.environment,
    stdio: ["ignore", "pipe", "inherit"],
  })
  const [said] = await Promise.race([once(daemon.stdout, "data"), once(daemon, "exit")])
  if (!(said instanceof Buffer)) throw new Error("the daemon stopped before it listened")
  const over = () => {
    daemon.kill()
    for (const script of scripts) rmSync(script)
  }
  return { over }
}

/** Let the sessions that wait go on, or hold the next ones again. */
export function letGo({ homes }: Pair, on = true): void {
  for (const at of [homes.python, homes.built]) {
    const go = join(homeOf(at), "go")
    if (on) writeFileSync(go, "")
    else rmSync(go, { force: true })
  }
}

/** Every session started so far, on one side. */
export function told(at: Home): ToldSession[] {
  const file = join(homeOf(at), "asked.jsonl")
  const said = existsSync(file) ? readFileSync(file, "utf8") : ""
  return said.split("\n").filter(Boolean).map((line): ToldSession => JSON.parse(line))
}
