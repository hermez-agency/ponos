/**
 * `config.toml` as text: parsed, searched for a line, and edited without losing one.
 *
 * The file is one somebody reads and annotates by hand, so it is never regenerated
 * from what was parsed: that would cost every comment in it, which is most of its
 * value. A line is found, replaced, added or removed, and the rest stays.
 */

import { parse, TomlError } from "smol-toml"

import { lines, trim, trimEnd } from "../text.ts"
import { isTable, str } from "./python.ts"

/** Configuration missing, unreadable or incomplete. */
export class ConfigError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "ConfigError"
  }
}

export type Parsed = Record<string, unknown>

/** The text's tables, whole numbers as `bigint`. Throws `TomlError`. */
export function parsed(text: string): Parsed {
  return parse(text, { integersAsBigInt: true })
}

/** The same, for a file somebody has to be told about. */
export function parsedFile(text: string, path: string): Parsed {
  try {
    return parsed(text)
  } catch (error) {
    if (!(error instanceof TomlError)) throw error
    const why = error.message.replace(/^Invalid TOML document: /, "").split("\n", 1)[0]
    throw new ConfigError(
      `${path} is not valid TOML: ${why} (at line ${error.line}, column ${error.column})`,
      { cause: error },
    )
  }
}

/** One table of a parsed file, dots followed: "notify.telegram" too. */
export function section(raw: Parsed, table: string): Parsed {
  let node: unknown = raw
  for (const part of table.split(".")) {
    node = isTable(node) && Object.hasOwn(node, part) ? node[part] : {}
  }
  return isTable(node) ? node : {}
}

// -- where a key is written ----------------------------------------------------

/** A table header, `[notify.telegram]`. */
const HEADER = /^\s*\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/
const PART = `"[^"]*"|'[^']*'|[A-Za-z0-9_-]+`
/** The key a line sets, quoted or dotted. */
const KEY = new RegExp(`^\\s*((?:${PART})(?:\\s*\\.\\s*(?:${PART}))*)\\s*=`)

function dotted(written: string): string[] {
  return (written.match(new RegExp(PART, "g")) ?? []).map((part) =>
    /^["']/.test(part) ? part.slice(1, -1) : part,
  )
}

/** The table a header line opens; empty for an array of tables, null for no header. */
export function headerOf(line: string): string[] | null {
  if (/^\s*\[\[/.test(line)) return []
  const found = HEADER.exec(line)?.[1]
  return found === undefined ? null : dotted(found)
}

/** The key a line sets, null when it sets none. */
export function keyOf(line: string): string[] | null {
  const found = KEY.exec(line)?.[1]
  return found === undefined ? null : dotted(found)
}

/** Whether `path` is `prefix`, or under it. */
export function isUnder(path: readonly string[], prefix: readonly string[]): boolean {
  return prefix.length <= path.length && prefix.every((part, index) => path[index] === part)
}

/**
 * The line a key is written on — or its table's header, or 0 when neither is. TOML
 * says what the file holds, not where: the key is looked for again in the text, under
 * the table it belongs to. An item of a list is its key's line.
 */
export function lineOf(text: string, where: readonly string[]): number {
  let [found, depth] = [0, 0]
  let table: string[] = []
  for (const [index, line] of lines(text).entries()) {
    const header = HEADER.exec(line)?.[1]
    let path: string[]
    if (header === undefined) {
      const key = keyOf(line)
      if (!key) continue
      path = [...table, ...key]
    } else {
      path = table = dotted(header)
    }
    if (path.length > depth && isUnder(where, path)) [found, depth] = [index + 1, path.length]
  }
  return found
}

// -- one line of it, written ---------------------------------------------------

/** What a setting may be written as. */
export type Writable = string | number | bigint | boolean | readonly unknown[]

const ESCAPES = [
  ["\\", "\\\\"],
  ['"', '\\"'],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
] as const

/**
 * One TOML right-hand side. A string is escaped rather than interpolated: a token with
 * a quote in it used to write a line that stopped the file from parsing.
 */
export function literal(value: Writable): string {
  if (typeof value === "boolean" || typeof value === "bigint") return String(value)
  if (typeof value === "number") {
    // TOML says inf where JavaScript says Infinity.
    return Number.isInteger(value) && Math.abs(value) < 1e16 ? String(value) : str(value)
  }
  if (typeof value !== "string") return `[${value.map((item) => literal(str(item))).join(", ")}]`
  let text = value
  for (const [raw, encoded] of ESCAPES) text = text.replaceAll(raw, encoded)
  return `"${Array.from(text)
    .filter((character) => character >= " ")
    .join("")}"`
}

function escaped(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&")
}

// Lines end at \n and nowhere else, which JavaScript's `^`, `$` and `.` do not say.
const START = String.raw`(?<![^\n])`
const END = String.raw`(?![^\n])`

/**
 * The text with one key of one table set — or, with null, removed. The line is edited
 * in place, or added right under the table's header, or with the table at the end of
 * the file. Removing rather than emptying is deliberate: a key the file does not carry
 * is one the loader fills in itself. `table` is written as between the brackets.
 */
export function writeLine(text: string, table: string, key: string, value: Writable | null): string {
  const written = /^[A-Za-z0-9_-]+$/.test(key) ? key : literal(key)
  const line = value === null ? "" : `${written} = ${literal(value)}`
  const header = new RegExp(`${START}\\[${escaped(table)}\\]\\s*${END}`).exec(text)
  if (!header) return line ? `${trimEnd(text)}\n\n[${table}]\n${line}\n` : text

  const start = header.index + header[0].length
  const following = text.slice(start).search(new RegExp(`${START}\\[`))
  const end = following < 0 ? text.length : start + following
  const body = text.slice(start, end)
  const spellings = `${escaped(key)}|${escaped(literal(key))}`
  const existing = new RegExp(`${START}(?:${spellings})\\s*=[^\\n]*`).exec(body)
  if (!existing) return line ? `${text.slice(0, start)}\n${line}${body}${text.slice(end)}` : text

  if (trim(existing[0]) === line) return text
  let stop = existing.index + existing[0].length
  if (!line && body[stop] === "\n") stop += 1
  return text.slice(0, start) + body.slice(0, existing.index) + line + body.slice(stop) + text.slice(end)
}
