/** The command line, read and refused as the Python reads and refuses it. */

import { execFileSync } from "node:child_process"
import { join } from "node:path"

import { expect, test } from "vitest"

import { PYTHON_PATH } from "../../../packages/db/test/support.ts"
import { type Command, parse, Values } from "../src/arguments.ts"
import { PONOS, VERBS } from "../src/commands.ts"
import { helpOf } from "../src/help.ts"

function python(what: string, asked: unknown): unknown {
  const script = join(import.meta.dirname, "python_side.py")
  return JSON.parse(execFileSync(PYTHON_PATH, [script, what], { input: JSON.stringify(asked), encoding: "utf8" }))
}

test("the help of every command is the Python's, narrow or wide", () => {
  const widths = [60, 80, 200]
  const told: Record<string, string> = {}
  const look = (command: Command, called: string, width: number, name: string) => {
    told[name] = helpOf(command, called, width)
    for (const verb of command.verbs?.commands ?? []) look(verb, `${called} ${verb.name}`, width, `${name} ${verb.name}`)
  }
  for (const width of widths) look(PONOS, "ponos", width, String(width))
  expect(told).toEqual(python("helps", widths))
})

test("the verbs are the Python's, in the order the console's command bar shows them", () => {
  expect(VERBS).toEqual(python("verbs", null))
})

const LINES = [
  ["run"],
  ["run", "--ticket", "PON-1", "--force", "--limit", "3"],
  ["run", "--lim", "3", "--dry"],
  ["run", "--limit=3"],
  ["run", "--limit", "+3"],
  ["run", "--limit", "-3"],
  ["run", "--limit", "x"],
  ["run", "--limit"],
  ["run", "--force=yes"],
  ["run", "--ticket", "--force"],
  ["run", "--bad"],
  ["run", "extra"],
  ["launch"],
  ["list", "one", "two", "--three"],
  ["history", "-n5"],
  ["history", "-n", "5", "--csv"],
  ["history", "-n"],
  ["history", "-5"],
  ["show"],
  ["show", "PON-1", "--result"],
  ["show", "--result", "PON-1"],
  ["move", "PON-1", "ready"],
  ["move", "PON-1"],
  ["move", "PON-1", "ready", "--from", "draft", "--at", "demain 9h"],
  ["move", "PON-1", "--from=draft", "ready"],
  ["move", "--from", "draft", "PON-1", "ready"],
  ["stop"],
  ["stop", "PON-1", "--abandon"],
  ["stop", "--yes", "PON-1"],
  ["stop", "PON-1", "PON-2"],
  ["pause", "--until", "demain", "9h", "--now"],
  ["pause", "--until", "+1h"],
  ["pause", "--until"],
  ["resume"],
  ["resume", "PON-1"],
  ["schedule", "PON-1", "lundi", "9h"],
  ["schedule", "PON-1"],
  ["comment", "PON-1", "fais", "ça"],
  ["comment", "PON-1", "- une liste"],
  ["comment", "PON-1", "--", "--force"],
  ["comment"],
  ["on", "PON-1"],
  ["on", "PON-1", "quand", "c'est", "fini"],
  ["edit", "PON-1", "--type", "code", "--at", "+2d", "--body", "-", "--priority", "-5"],
  ["edit", "PON-1", "--title", ""],
  ["edit", "PON-1", "--t", "x"],
  ["logs", "-f"],
  ["logs", "PON-1", "-f", "--raw"],
  ["logs", "-fx"],
  ["extras", "foo"],
  ["extras"],
  ["extras", "add", "browser"],
  ["export", "--no-tickets", "--skip", "goals", "--skip", "ideas", "-o", "there"],
  ["export", "--skip", "tickets"],
  ["export", "--tickets"],
  ["import", "one.zip", "--only", "tickets"],
  ["migrate"],
  ["migrate", "export", "-othere"],
  ["migrate", "import"],
  ["service"],
  ["service", "run", "--port", "80a"],
  ["service", "restart"],
  ["mcp", "list", "-n", "3"],
  ["mcp", "revoke"],
  ["hook", "pre-tool-use"],
  ["hook", "other", "--rules", "x"],
  ["vault", "set", "NPM", "--project", "a", "--project", "b", "--kind", "login"],
  ["vault", "set", "NPM", "--kind", "poem"],
  ["vault", "rm"],
  ["machine"],
  ["machine", "totp", "--off"],
  ["computer"],
  ["computer", "orca", "on"],
  ["computer", "bad"],
  ["tailscale", "watch", "--interval", "5"],
  ["notify", "--pair"],
  ["notify", "bonjour à tous", "--digest"],
  ["diagnose", "les", "mails", "--draft"],
  ["clean", "--force", "--days", "3"],
  ["clean", "-h"],
  ["vault", "set", "--help"],
]

/** What the Python gives an argument nobody said, which a command here says where it reads it. */
const asRead = (given: Record<string, unknown>, values: Values) =>
  Object.fromEntries(
    Object.entries(given).flatMap(([name]) => {
      const read = values.flag(name) || values.text(name) || values.texts(name) || values.number(name)
      return read === undefined || read === false || read === "" ? [] : [[name, read]]
    }),
  )

/** The choices of a refusal, quoted by the argparse of 3.13 and no longer by the one of 3.14. */
const unquoted = (text: string) => text.replace(/\(choose from .*\)/, (choices) => choices.replaceAll("'", ""))

test("a line is read as the Python reads it, or refused in the same words", () => {
  const answers = python("parsed", LINES) as ({ read: Record<string, unknown> } | { code: number; text: string })[]
  const told = LINES.map((line) => ({ line, answer: parse(PONOS, line, 80) }))
  told.forEach(({ line, answer }, index) => {
    const theirs = answers[index]
    if (!theirs) throw new Error(`no answer to ${line.join(" ")}`)
    if ("code" in answer) return expect([line, answer]).toEqual([line, "code" in theirs ? { ...theirs, text: unquoted(theirs.text) } : theirs])
    if (!("read" in theirs)) throw new Error(`${line.join(" ")}: ${theirs.text}`)
    const { read } = theirs
    // The values it said, against the ones that are not the Python's own when nothing is said.
    const said = asRead(read, answer.values)
    for (const [name, value] of Object.entries(said)) expect([line, name, value]).toEqual([line, name, read[name]])
    const unsaid = Object.entries(read).filter(([name, value]) => !(name in said) && String(value ?? "") && value !== false && !STANDING.has(name))
    expect([line, unsaid]).toEqual([line, []])
  })
})

/** What stands when it is not said: the command, its verb, and the numbers and words of `default=`. */
const STANDING = new Set(["command", "action", "number", "days", "interval", "tickets", "kind", "setting"])

test("a version is asked for wherever it is said, and stops the line there", () => {
  expect(parse(PONOS, ["--version", "launch"], 80)).toEqual({ code: 0, text: "", version: true })
})
