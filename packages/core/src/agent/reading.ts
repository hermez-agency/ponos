/**
 * How a value of the file is read, and what is kept of one that is not.
 *
 * Not zod, which the shared half uses: what an installation's file relies on is the
 * leniency the Python loader has always had — `"yes"` is true, `12.9` is twelve, a
 * misspelt choice is the default — and each refusal has to come out with its key, its
 * value and the sentence the guide quotes. A schema library brings its own answer to
 * all of these; a reader is a function, and a table a list of them.
 */

import { numeric } from "../priority.ts"
import { trim, trimEnd } from "../text.ts"
import { isTable, str } from "./python.ts"

/** The file says nothing by that value: the default answers. */
export const UNSAID = Symbol("unsaid")

/** A value no rule reads, and why. */
export class Unread extends Error {
  /** Which item of a list it is about. */
  readonly item: number | undefined

  constructor(why: string, item?: number) {
    super(why)
    this.item = item
  }
}

export type Reader<T> = (value: unknown) => T | typeof UNSAID

/** What was refused: where, the value, and why — null for a name the file does not know. */
export interface Refusal {
  where: readonly string[]
  value: unknown
  why: string | null
}

/** A part of the file: a key, or a table of them. */
export interface Part<T> {
  initial: T
  read(value: unknown, where: readonly string[], refused: Refusal[]): T
}
export type Value<P> = P extends Part<infer T> ? T : never

type Parts = Readonly<Record<string, Part<unknown>>>

/** A table whose keys are known: one that is not is refused. */
export interface Table<P extends Parts> extends Part<{ [Key in keyof P]: Value<P[Key]> }> {
  parts: P
}

export function key<T>(reader: Reader<T>, initial: NoInfer<T>): Part<T> {
  return {
    initial,
    read(value, where, refused) {
      try {
        const read = reader(value)
        return read === UNSAID ? initial : read
      } catch (error) {
        if (!(error instanceof Unread)) throw error
        const item = error.item === undefined ? undefined : (value as unknown[])[error.item]
        refused.push(
          error.item === undefined
            ? { where, value, why: error.message }
            : { where: [...where, String(error.item)], value: item, why: error.message },
        )
        return initial
      }
    },
  }
}

export function table<P extends Parts>(name: string, parts: P): Table<P> {
  type Read = { [Key in keyof P]: Value<P[Key]> }
  const of = (each: (part: Part<unknown>, name: string) => unknown) =>
    Object.fromEntries(Object.entries(parts).map(([one, part]) => [one, each(part, one)])) as Read
  const initial = of((part) => part.initial)
  return {
    parts,
    initial,
    read(value, where, refused) {
      if (!isTable(value)) {
        refused.push({ where, value, why: `Input should be a valid dictionary or instance of ${name}` })
        return initial
      }
      const read = of((part, one) =>
        Object.hasOwn(value, one) ? part.read(value[one], [...where, one], refused) : part.initial,
      )
      for (const [one, given] of Object.entries(value)) {
        if (!Object.hasOwn(parts, one)) refused.push({ where: [...where, one], value: given, why: null })
      }
      return read
    },
  }
}

/** A table whose keys are the file's to choose, each named as `naming` reads it. */
export function named<T>(part: Part<T>, naming: (name: string) => string = (name) => name): Part<Record<string, T>> {
  return {
    initial: {},
    read(value, where, refused) {
      if (!isTable(value)) {
        refused.push({ where, value, why: "Input should be a valid dictionary" })
        return {}
      }
      const read = new Map<string, T>()
      for (const [written, given] of Object.entries(value)) {
        let name = written
        try {
          name = naming(written)
        } catch (error) {
          if (!(error instanceof Unread)) throw error
          refused.push({ where: [...where, written, "[key]"], value: written, why: error.message })
        }
        read.set(name, part.read(given, [...where, written], refused))
      }
      return Object.fromEntries(read)
    },
  }
}

// -- the readers -----------------------------------------------------------------

const TRUE = ["1", "on", "t", "true", "y", "yes"]
const FALSE = ["0", "off", "f", "false", "n", "no"]

export function flag(value: unknown): boolean {
  if (typeof value === "boolean") return value
  if (value === 0 || value === 1) return value === 1
  if (typeof value === "string" || typeof value === "bigint" || Number.isInteger(value)) {
    const word = String(value).toLowerCase()
    if (TRUE.includes(word)) return true
    if (FALSE.includes(word)) return false
    throw new Unread("Input should be a valid boolean, unable to interpret input")
  }
  throw new Unread("Input should be a valid boolean")
}

const WHOLE = /^[+-]?\d+(?:_\d+)*(?:\.0+)?$/

/** A whole number: cut from a fraction, as `int()` cuts it. */
export function whole(value: unknown): number {
  if (typeof value === "boolean" || typeof value === "bigint") return Number(value)
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Unread("Input should be a finite number")
    return Math.trunc(value) + 0
  }
  if (typeof value !== "string") throw new Unread("Input should be a valid integer")
  const written = trim(value)
  if (!WHOLE.test(written)) {
    throw new Unread("Input should be a valid integer, unable to parse string as an integer")
  }
  return Number(written.replaceAll("_", "")) + 0
}

/** Held between a floor and a ceiling rather than refused past them. */
export function within(least: number, most = Infinity): Reader<number> {
  return (value) => Math.min(most, Math.max(least, whole(value)))
}

function plain(value: unknown, item?: number): string {
  if (typeof value === "string") return value
  // A Telegram chat is a number to TOML, and a string to everything downstream.
  if (typeof value === "number" || typeof value === "bigint") return str(value)
  throw new Unread("Input should be a valid string", item)
}

export function text(value: unknown): string {
  return trim(plain(value))
}

/** Text as it was written, spaces included. */
export function verbatim(value: unknown): string {
  return plain(value)
}

/** Text, an empty one being the file saying nothing. */
export const filled: Reader<string> = (value) => text(value) || UNSAID

/** An address, without the slash that would make `…/v1//messages` of what is joined to it. */
export function address(value: unknown): string {
  return trimEnd(text(value), "/")
}

/**
 * A word among these, whatever its case, and the default for any other. Filtered
 * rather than refused: a typo there must neither stop the runner nor be read as some
 * other choice.
 */
export function oneOf<Choice extends string>(choices: readonly Choice[]): Reader<Choice> {
  return (value) => {
    const word = trim(str(value)).toLowerCase()
    return choices.find((choice) => choice.toLowerCase() === word) ?? UNSAID
  }
}

/** `float(value)`, null for what it would not read. */
function amount(value: unknown): number | null {
  if (typeof value === "number") return value
  if (typeof value === "bigint" || typeof value === "boolean") return Number(value)
  return typeof value === "string" ? numeric(value) : null
}

/** Dollars: 0, no limit, for one that is empty, negative or not a number. */
export function dollars(value: unknown): number {
  const read = amount(value) ?? 0
  return read > 0 ? read : 0
}

/** A list as the file wrote it, a comma-separated line as well as an array. */
export function items(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  return str(value).replaceAll(",", " ").split(/\s+/).filter(Boolean)
}

/** A list of names, joined into the one line everything downstream reads. */
export function joined(separator: string): Reader<string> {
  return (value) =>
    Array.isArray(value) ? value.map((item) => trim(str(item))).join(separator) : trim(str(value))
}

/** Sentences, the blank ones dropped. An empty list is an answer; what is no list is none. */
export const sentences: Reader<readonly string[]> = (value) =>
  Array.isArray(value) ? value.map((item) => trim(str(item))).filter(Boolean) : UNSAID

/** Names, once each. */
export function distinct(values: readonly unknown[]): string[] {
  return [...new Set(values.map((item) => trim(str(item))).filter(Boolean))]
}

/** The words of a list that are among these; one that is not is dropped. */
export function chosenFrom(choices: readonly string[]): Reader<readonly string[]> {
  return (value) => {
    if (!Array.isArray(value)) throw new Unread("Input should be a valid tuple")
    return value
      .map((item, index) => trim(plain(item, index)).toLowerCase())
      .filter((word) => choices.includes(word))
  }
}
