/**
 * A command line read, and refused, as `argparse` does — down to its `--help`.
 *
 * Not `parseArgs` of Node, which reads options but knows neither a sub-command, nor a
 * positional, nor a help: scripts and agents type `--lim 3`, `-n5` or `--from=ready` because
 * the Python takes them, and tell a mistyped command from a failed one by its 2. What is
 * here is what the commands of Ponos use of `argparse`, not the whole of it; `help.ts` draws
 * the rest.
 */

import { helpOf, usageOf } from "./help.ts"

export interface Argument {
  /** `--ticket`, `-n`; none for a positional. */
  flags: readonly string[]
  name: string
  help: string
  /** `one` value, an `optional` one, `some` (one at least), `any` number of them, or none: a flag. */
  takes: "one" | "optional" | "some" | "any" | "nothing"
  metavar?: string
  choices?: readonly string[]
  whole?: boolean
  /** Given again, it adds to what it said. */
  repeats?: boolean
  required?: boolean
  /** The flag that says the contrary, `--no-tickets`. */
  contrary?: string
}

export interface Command {
  name: string
  /** The line under its name in the list of its parent. */
  help: string
  /** The paragraph over its own help. */
  description?: string
  arguments: readonly Argument[]
  /** What it is asked to do, one of these, by a first word. */
  verbs?: { name: string; help: string; commands: readonly Command[] }
  /** The verb meant when none is said. */
  otherwise?: string
}

type Told = Omit<Partial<Argument>, "flags" | "name" | "help">

/** An option: its flags, then what it says; its name is its long flag's unless `as` says another. */
export function option(flags: string, help: string, { as, ...told }: Told & { as?: string } = {}): Argument {
  const said = flags.split(" ")
  const long = said.find((one) => one.startsWith("--")) ?? said[0] ?? ""
  return { flags: said, name: as ?? long.replace(/^-+/, "").replaceAll("-", "_"), help, takes: "one", ...told }
}

export function flag(flags: string, help: string, told: Told = {}): Argument {
  return option(flags, help, { takes: "nothing", ...told })
}

export function positional(name: string, help: string, told: Told = {}): Argument {
  return { flags: [], name, help, takes: "one", ...told }
}

export const HELP = flag("-h --help", "show this help message and exit")

/** What was typed, by the name of each argument. */
export class Values {
  readonly #given: ReadonlyMap<string, unknown>

  constructor(given: ReadonlyMap<string, unknown>) {
    this.#given = given
  }

  flag(name: string): boolean {
    return this.#given.get(name) === true
  }
  /** Undefined when it was not said, which is not the same as said empty. */
  text(name: string): string | undefined {
    const value = this.#given.get(name)
    return typeof value === "string" ? value : undefined
  }
  texts(name: string): string[] | undefined {
    const value = this.#given.get(name)
    return Array.isArray(value) ? value.map(String) : undefined
  }
  number(name: string): number | undefined {
    const value = this.#given.get(name)
    return typeof value === "number" ? value : undefined
  }
  has(name: string): boolean {
    return this.#given.has(name)
  }
}

/** A line that stops there: its help asked for, or what is wrong with it. */
export interface Ended {
  code: 0 | 2
  text: string
  /** `--version`: what answers it is not known here. */
  version?: true
}

export interface Asked {
  /** The words that lead to it: `["vault", "set"]`; none for the name of the product alone. */
  path: string[]
  values: Values
}

/** How Python writes a string it quotes. */
export function repr(text: string): string {
  const quote = text.includes("'") && !text.includes('"') ? '"' : "'"
  const escaped = text.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\t", "\\t").replaceAll("\r", "\\r")
  return `${quote}${quote === "'" ? escaped.replaceAll("'", "\\'") : escaped}${quote}`
}

/** What stops the reading, thrown so that nothing after it is read. */
class Stop extends Error {
  readonly ended: Ended

  constructor(ended: Ended) {
    super(ended.text)
    this.ended = ended
  }
}

/** `argv` as `command` reads it: what is asked for, or why it stops there. */
export function parse(command: Command, argv: readonly string[], width: number): Asked | Ended {
  try {
    const { path, given, unknown } = new Reading(command, command.name, width).read(argv)
    if (unknown.length > 0) {
      const usage = usageOf(command, command.name, width)
      return { code: 2, text: `${usage}${command.name}: error: unrecognized arguments: ${unknown.join(" ")}\n` }
    }
    return { path, values: new Values(given) }
  } catch (error) {
    if (error instanceof Stop) return error.ended
    throw error
  }
}

interface Read {
  path: string[]
  given: Map<string, unknown>
  unknown: string[]
}

/** An option met in the line: the argument it is, and what was stuck to it. */
interface Met {
  flag: string
  argument: Argument | null
  stuck?: string
}

const NEGATIVE = /^-(?:\d+(?:_\d+)*(?:\.\d+(?:_\d+)*)?|\.\d+(?:_\d+)*)$/
const LEAST = { one: 1, optional: 0, some: 1, any: 0, nothing: 0 } as const
const MOST = { one: 1, optional: 1, some: Infinity, any: Infinity, nothing: 0 } as const
const EXPECTED = {
  one: "expected one argument",
  optional: "expected at most one argument",
  some: "expected at least one argument",
  any: "",
  nothing: "",
} as const

class Reading {
  readonly #command: Command
  readonly #called: string
  readonly #width: number
  readonly #options: ReadonlyMap<string, Argument>
  readonly #given = new Map<string, unknown>()
  readonly #unknown: string[] = []
  #waiting: Argument[]

  constructor(command: Command, called: string, width: number) {
    this.#command = command
    this.#called = called
    this.#width = width
    const options = [HELP, ...command.arguments].filter(({ flags }) => flags.length > 0)
    this.#options = new Map(
      options.flatMap((one) => [...one.flags, ...(one.contrary ? [one.contrary] : [])].map((name) => [name, one])),
    )
    this.#waiting = command.arguments.filter(({ flags }) => flags.length === 0)
  }

  read(argv: readonly string[]): Read {
    const { verbs } = this.#command
    // What is an option and what is a value is settled first, as `argparse` does it.
    const met = this.#sorted(argv)
    let at = 0
    while (at < argv.length) {
      const one = met[at]
      if (one) {
        at = this.#option(one, argv, met, at)
        continue
      }
      if (verbs && argv[at] !== "--") return this.#verb(argv.slice(at))
      const end = endOfValues(met, at)
      this.#positionals(argv.slice(at, end))
      at = end
    }
    this.#complete()
    return { path: [], given: this.#given, unknown: this.#unknown }
  }

  #fail(message: string): never {
    const usage = usageOf(this.#command, this.#called, this.#width)
    throw new Stop({ code: 2, text: `${usage}${this.#called}: error: ${message}\n` })
  }

  /** For each word, the option it is; undefined for a value. */
  #sorted(argv: readonly string[]): (Met | undefined)[] {
    let over = false
    return argv.map((word) => {
      if (over) return undefined
      if (word === "--") {
        over = true
        return undefined
      }
      return this.#met(word)
    })
  }

  #met(word: string): Met | undefined {
    if (!word.startsWith("-") || word === "-") return undefined
    const whole = this.#options.get(word)
    if (whole) return { flag: word, argument: whole }
    const equal = word.indexOf("=")
    const [name, stuck] = equal < 0 ? [word, undefined] : [word.slice(0, equal), word.slice(equal + 1)]
    const exact = this.#options.get(name)
    if (exact) return { flag: name, argument: exact, ...(stuck !== undefined && { stuck }) }
    if (word.startsWith("--")) {
      const near = [...this.#options.keys()].filter((one) => one.startsWith(name))
      if (near.length > 1) this.#fail(`ambiguous option: ${word} could match ${near.join(", ")}`)
      const [only] = near
      const argument = only === undefined ? undefined : this.#options.get(only)
      if (only && argument) return { flag: only, argument, ...(stuck !== undefined && { stuck }) }
    } else {
      const short = word.slice(0, 2)
      const argument = this.#options.get(short)
      if (argument) return { flag: short, argument, stuck: word.slice(2) }
    }
    if (NEGATIVE.test(word) || word.includes(" ")) return undefined
    return { flag: word, argument: null }
  }

  /** One option and its values; where the reading goes on. */
  #option({ flag: said, argument, stuck }: Met, argv: readonly string[], met: readonly (Met | undefined)[], at: number): number {
    if (!argument) {
      this.#unknown.push(argv[at] ?? "")
      return at + 1
    }
    const called = argument.flags.join("/") + (argument.contrary ? `/${argument.contrary}` : "")
    if (argument.takes === "nothing") {
      this.#set(argument, said !== argument.contrary)
      if (stuck === undefined) return at + 1
      // `-fx` is `-f -x`; anything else stuck to a flag is a mistake.
      const next = said.startsWith("--") || stuck === "" ? undefined : this.#options.get(`-${stuck[0]}`)
      if (!next) {
        if (said.startsWith("--") || stuck === "") this.#fail(`argument ${called}: ignored explicit argument ${repr(stuck)}`)
        this.#unknown.push(`-${stuck}`)
        return at + 1
      }
      return this.#option({ flag: `-${stuck[0]}`, argument: next, ...(stuck.length > 1 && { stuck: stuck.slice(1) }) }, argv, met, at)
    }
    if (stuck !== undefined) {
      this.#keep(argument, called, [stuck])
      return at + 1
    }
    const end = Math.min(endOfValues(met, at + 1), at + 1 + MOST[argument.takes])
    // `--` says that what follows is values; it is none itself.
    const values = argv.slice(at + 1, end).filter((word) => word !== "--")
    if (values.length < LEAST[argument.takes]) this.#fail(`argument ${called}: ${EXPECTED[argument.takes]}`)
    this.#keep(argument, called, values)
    return end
  }

  /** The words of a row of values, handed to the positionals that still wait for theirs. */
  #positionals(words: readonly string[]): void {
    let left = words.filter((word, index) => word !== "--" || words.indexOf("--") !== index)
    while (this.#waiting.length > 0 && left.length > 0) {
      const [argument, ...after] = this.#waiting
      if (!argument) break
      const kept = after.reduce((total, one) => total + LEAST[one.takes], 0)
      const most = Math.max(LEAST[argument.takes], Math.min(MOST[argument.takes], left.length - kept))
      if (left.length < most) break
      this.#keep(argument, argument.name, left.slice(0, most))
      left = left.slice(most)
      this.#waiting = after
    }
    this.#unknown.push(...left)
  }

  #verb(words: readonly string[]): Read {
    const { verbs } = this.#command
    const [word = "", ...rest] = words
    const commands = verbs?.commands ?? []
    const verb = commands.find(({ name }) => name === word)
    if (!verb) this.#refused(verbs?.name ?? "", word, commands.map(({ name }) => name))
    const { path, given, unknown } = new Reading(verb, `${this.#called} ${word}`, this.#width).read(rest)
    return { path: [word, ...path], given: new Map([...this.#given, ...given]), unknown: [...this.#unknown, ...unknown] }
  }

  #refused(called: string, word: string, choices: readonly string[]): never {
    this.#fail(`argument ${called}: invalid choice: ${repr(word)} (choose from ${choices.join(", ")})`)
  }

  #keep(argument: Argument, called: string, words: readonly string[]): void {
    const { choices, takes, whole } = argument
    const read = words.map((word) => {
      if (choices && !choices.includes(word)) this.#refused(called, word, choices)
      if (!whole) return word
      if (!/^\s*[+-]?\d+(_\d+)*\s*$/.test(word)) this.#fail(`argument ${called}: invalid int value: ${repr(word)}`)
      return Number(word.replaceAll("_", ""))
    })
    this.#set(argument, takes === "some" || takes === "any" ? read : read[0])
  }

  #set({ name, repeats }: Argument, value: unknown): void {
    if (name === "help") throw new Stop({ code: 0, text: helpOf(this.#command, this.#called, this.#width) })
    if (name === "version") throw new Stop({ code: 0, text: "", version: true })
    const before = this.#given.get(name)
    this.#given.set(name, repeats ? [...(Array.isArray(before) ? before : []), value] : value)
  }

  #complete(): void {
    const missing = this.#command.arguments.filter((one) => {
      return one.flags.length === 0 ? this.#waiting.includes(one) && LEAST[one.takes] > 0 : one.required && !this.#given.has(one.name)
    })
    const called = missing.map(({ flags, name }) => flags.join("/") || name)
    if (called.length > 0) this.#fail(`the following arguments are required: ${called.join(", ")}`)
  }
}

/** Where the row of values that starts at `from` ends. */
function endOfValues(met: readonly (Met | undefined)[], from: number): number {
  const next = met.findIndex((one, index) => index >= from && one !== undefined)
  return next < 0 ? met.length : next
}
