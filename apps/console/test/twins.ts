/**
 * Two homes that were one: the installed console writes on the first, the rewritten one on
 * the second, and what each answered and left in its database is compared.
 *
 * What a write draws — an id, a key, a moment — cannot be the same twice. A drawn value is
 * paired with the other side's the first time the two meet, and has to be the same pair from
 * then on: an id mistaken for another is a difference.
 */

import { dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { expect } from "vitest"

import { expectShaped } from "./shaped.ts"
import { type Answer, ask, type Asked, builtConsole, type Home, pythonConsole, twin } from "./support.ts"

const MOMENT = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/
/** An id, a digest or a key, alone or within a sentence. */
const DRAWN = /\b[0-9a-f]{12,64}\b|^[0-9a-f]{8}$|^[\w-]{32}$/g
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
  }

  /** `value` with what was drawn named after the Python's, wherever `other` holds its pair. */
  #paired(value: unknown, other: unknown, side: Side): unknown {
    if (typeof value === "string") return this.#text(value, typeof other === "string" ? other : "", side)
    if (Array.isArray(value)) return value.map((one, index) => this.#paired(one, Array.isArray(other) ? other[index] : undefined, side))
    if (typeof value !== "object" || value === null) return value
    const its = typeof other === "object" && other !== null ? (other as Record<string, unknown>) : {}
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, this.#paired(one, its[key], side)]))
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

  post(path: Each<string>, body: Each<unknown> = {}, status = 200): Promise<Sides<Answer>> {
    return this.ask("POST", path, typeof body === "function" ? (of) => ({ body: body(of) }) : { body }, status)
  }
}
