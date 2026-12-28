/** The command line: its help, and how each line is read or refused. */

import { expect, test } from "vitest"

import { type Command, parse, Values } from "../src/arguments.ts"
import { PONOS, VERBS } from "../src/commands.ts"
import { helpOf } from "../src/help.ts"

test("the help of every command, narrow or wide", () => {
  const widths = [60, 80, 200]
  const told: Record<string, string> = {}
  const look = (command: Command, called: string, width: number, name: string) => {
    told[name] = helpOf(command, called, width)
    for (const verb of command.verbs?.commands ?? []) look(verb, `${called} ${verb.name}`, width, `${name} ${verb.name}`)
  }
  for (const width of widths) look(PONOS, "ponos", width, String(width))
  expect(told).toMatchSnapshot()
})

test("the verbs, in the order the console's command bar shows them", () => {
  expect(VERBS).toMatchSnapshot()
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

/** Every name an argument is known by, wherever it is. */
const namesOf = (command: Command): string[] =>
  [...command.arguments.map(({ name }) => name), ...(command.verbs?.commands ?? []).flatMap(namesOf)]
const NAMES = [...new Set(namesOf(PONOS))]

const said = (values: Values) =>
  Object.fromEntries(
    NAMES.filter((name) => values.has(name)).map((name) => [name, values.flag(name) || (values.text(name) ?? values.texts(name) ?? values.number(name) ?? false)]),
  )

test("a line is read, or refused in its own words", () => {
  for (const line of LINES) {
    const answer = parse(PONOS, line, 80)
    expect("values" in answer ? { path: answer.path, said: said(answer.values) } : answer).toMatchSnapshot(line.join(" "))
  }
})

test("a version is asked for wherever it is said, and stops the line there", () => {
  expect(parse(PONOS, ["--version", "launch"], 80)).toEqual({ code: 0, text: "", version: true })
})
