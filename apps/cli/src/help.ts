/** The usage and the help of a command, laid out as `argparse` lays them out: compared with it, line for line. */

import { type Argument, type Command, HELP } from "./arguments.ts"

/** Where the explanations start at most, whatever the length of what they explain. */
const FURTHEST = 24

const long = (text: string): number => [...text].length

function metavar({ choices, flags, metavar: said, name }: Argument): string {
  return said ?? (choices ? `{${choices.join(",")}}` : flags.length > 0 ? name.toUpperCase() : name)
}

/** What an argument takes, as a usage writes it. */
function taken(argument: Argument): string {
  const shown = metavar(argument)
  switch (argument.takes) {
    case "one":
      return shown
    case "optional":
      return `[${shown}]`
    case "some":
      return `${shown} [${shown} ...]`
    case "any":
      return `[${shown} ...]`
    case "nothing":
      return ""
  }
}

const verbsOf = ({ verbs }: Command): string => (verbs ? `{${verbs.commands.map(({ name }) => name).join(",")}}` : "")

const isOption = ({ flags }: Argument): boolean => flags.length > 0

/** `usage: ponos run [-h] …`, over several lines past `width`. */
export function usageOf(command: Command, called: string, width: number): string {
  const options = [HELP, ...command.arguments.filter(isOption)].map((one) => {
    const flags = one.contrary ? [...one.flags, one.contrary].join(" | ") : (one.flags[0] ?? "")
    const said = [flags, taken(one)].filter(Boolean).join(" ")
    return one.required ? said : `[${said}]`
  })
  const values = command.arguments.filter((one) => !isOption(one)).map(taken)
  if (command.verbs) values.push(`${verbsOf(command)} ...`)
  const whole = `usage: ${[called, ...options, ...values].join(" ")}`
  const room = width - 2
  if (long(whole) <= room) return `${whole}\n`
  const indent = " ".repeat("usage: ".length + long(called) + 1)
  const rows = [...laid([called, ...options], room, indent, "usage: "), ...laid(values, room, indent, indent)]
  return `${rows.join("\n")}\n`
}

function laid(parts: readonly string[], room: number, indent: string, first: string): string[] {
  const rows: string[] = []
  let row = ""
  for (const part of parts) {
    const start = rows.length === 0 ? first : indent
    if (row && long(start) + long(row) + 1 + long(part) > room) {
      rows.push(start + row)
      row = part
    } else row = row ? `${row} ${part}` : part
  }
  if (row) rows.push((rows.length === 0 ? first : indent) + row)
  return rows
}

/** One line of a help: what is typed, what it does, and how far in it stands. */
interface Explained {
  typed: string
  help: string
  indent: number
}

export function helpOf(command: Command, called: string, width: number): string {
  const { description, verbs } = command
  const values: Explained[] = command.arguments
    .filter((one) => !isOption(one))
    .map((one) => ({ typed: metavar(one), help: one.help, indent: 2 }))
  if (verbs) {
    values.push({ typed: verbsOf(command), help: verbs.help, indent: 2 })
    values.push(...verbs.commands.map(({ help, name }) => ({ typed: name, help, indent: 4 })))
  }
  const options: Explained[] = [HELP, ...command.arguments.filter(isOption)].map((one) => {
    const flags = [...one.flags, ...(one.contrary ? [one.contrary] : [])].join(", ")
    return { typed: [flags, taken(one)].filter(Boolean).join(" "), help: one.help, indent: 2 }
  })
  const room = width - 2
  // A verb is measured as if it stood where its parent does.
  const widest = Math.max(...[...values, ...options].map(({ typed }) => long(typed) + 2))
  const column = Math.min(widest + 2, Math.min(FURTHEST, Math.max(room - 20, 4)))
  const section = (title: string, lines: readonly Explained[]) =>
    lines.length > 0 ? [`${title}:\n${lines.map((line) => explained(line, column, room)).join("")}`] : []
  const parts = [
    usageOf(command, called, width),
    ...(description ? [`${wrapped(description, room).join("\n")}\n`] : []),
    ...section("positional arguments", values),
    ...section("options", options),
  ]
  return parts.join("\n")
}

function explained({ help, indent, typed }: Explained, column: number, room: number): string {
  const lines = wrapped(help, Math.max(room - column, 11))
  const margin = " ".repeat(column)
  const said = " ".repeat(indent) + typed
  const beside = long(said) <= column - 2
  const rows = lines.map((line, index) => (index === 0 && beside ? said.padEnd(column + said.length - long(said)) : margin) + line)
  return `${[...(beside ? [] : [said]), ...rows].join("\n")}\n`
}

const WORD = String.raw`[\p{L}\p{N}_!"'&.,?]`
const LETTER = String.raw`[\p{L}_]`
/** Where a line may be cut: `wordsep_re` of Python's `textwrap`, hyphens included. */
const CUTS = new RegExp(
  String.raw`(\s+|(?<=${WORD})-{2,}(?=[\p{L}\p{N}_])|\S+?(?:-(?:(?<=${LETTER}{2}-)|(?<=${LETTER}-${WORD}-))(?=${LETTER}-?${LETTER})|(?=\s|$)|(?<=${WORD})(?=-{2,}[\p{L}\p{N}_])))`,
  "u",
)

/** `textwrap.wrap`: a word longer than the line is broken where it ends. */
export function wrapped(text: string, room: number): string[] {
  const chunks = text.trim().replaceAll(/\s+/g, " ").split(CUTS).filter(Boolean)
  const rows: string[] = []
  let row = ""
  for (let chunk of chunks) {
    if (long(row) + long(chunk) > room) {
      if (row.trim()) rows.push(row.trimEnd())
      row = ""
    }
    if (!row && chunk === " ") continue
    for (; long(chunk) > room; chunk = [...chunk].slice(room).join("")) rows.push([...chunk].slice(0, room).join(""))
    row += chunk
  }
  if (row.trim()) rows.push(row.trimEnd())
  return rows
}
