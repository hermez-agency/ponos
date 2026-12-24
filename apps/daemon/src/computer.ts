/**
 * What a session may do on the desktop, driven by Cua Driver — the part of `computer.py` the
 * guards' hook reads. It starts at every tool call: nothing here but `node:fs`.
 *
 * An application is allowed in the background (its accessibility tree alone) or in the
 * foreground (pixels and keyboard too). Whatever the lists say, a password manager, a
 * terminal and Ponos's own console are refused; and a call no application can be found in is
 * refused as well, unless it only lists what is there.
 */

import { readFileSync } from "node:fs"

/** The name of the MCP server a session is given, and so the prefix of its tools. */
export const SERVER = "cua-driver"
export const PREFIX = `mcp__${SERVER}__`

/** Refused whatever the lists say, as a part of the name an action gives, in lowercase. */
const REFUSED = [
  // password managers
  "keepass",
  "bitwarden",
  "1password",
  "lastpass",
  "dashlane",
  "enpass",
  "proton pass",
  "keeper security",
  "seahorse",
  "passwords and keys",
  "gnome-keyring",
  // terminals
  "terminal",
  "konsole",
  "xterm",
  "alacritty",
  "kitty",
  "tilix",
  "wezterm",
  "ptyxis",
  "gnome-console",
  "kgx",
  "tmux",
  "guake",
  "terminator",
  // Ponos's own console
  "ponos",
]

/** The arguments that name the application or the window a call is about. */
const APPS = ["app", "app_name", "application", "bundle_id", "process", "process_name"]
const WINDOWS = ["window", "window_title"]
const PIDS = ["pid", "process_id"]
/** Those that carry what an action types. */
const TYPED = ["text", "value", "string", "content"]
/** A tool whose name holds one of these acts on pixels or on the keyboard. */
const PIXELS = ["screenshot", "click", "type", "key", "scroll", "drag", "move", "mouse", "hotkey"]
/** The tools that only list what is there, and touch nothing. */
const DISCOVERY = /^(?:list_|get_screen|get_cursor|check_|version)/i

export type Arguments = Readonly<Record<string, unknown>>

/** The applications a session may drive, by mode. */
export interface Applications {
  background: readonly string[]
  foreground: readonly string[]
}

const holdsOneOf = (words: readonly string[], name: string): boolean =>
  words.some((word) => name.toLowerCase().includes(word))

function strings(given: Arguments, keys: readonly string[]): string[] {
  return keys.map((key) => given[key]).filter((value) => typeof value === "string")
}

const named = (given: Arguments, keys: readonly string[]): string[] =>
  strings(given, keys)
    .map((name) => name.trim())
    .filter(Boolean)

function isListed(listed: readonly string[], name: string): boolean {
  const asked = name.toLowerCase()
  return listed.some((one) => one !== "" && (asked.includes(one.toLowerCase()) || one.toLowerCase().includes(asked)))
}

function pids(given: Arguments): number[] {
  return PIDS.map((key) => given[key])
    .map((value) => (typeof value === "string" && /^\s*\d+\s*$/.test(value) ? Number(value) : value))
    .filter((value) => typeof value === "number" && Number.isInteger(value) && value > 0)
    .map(Number)
}

/** What the system calls a process: its name and its program; none once it is gone. */
export function processNames(pid: number): string[] {
  const names: string[] = []
  try {
    names.push(readFileSync(`/proc/${pid}/comm`, "utf8").trim())
    const [program = ""] = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")
    names.push(program.split("/").findLast(Boolean) ?? "")
  } catch {
    // Gone, or not ours to read: whatever was read stands.
  }
  return [...new Set(names)].filter(Boolean)
}

/** Why this Cua Driver call must not run, or ""; `tool` is named as Claude Code names it. */
export function decide(tool: string, given: Arguments, { background, foreground }: Applications): string {
  if (!tool.startsWith(PREFIX)) return ""
  const action = tool.slice(PREFIX.length)
  const applications = named(given, APPS)
  // A call by process number names its application only through the system.
  const processes = pids(given).flatMap(processNames)
  const never = [...applications, ...processes, ...named(given, WINDOWS)].find((name) => holdsOneOf(REFUSED, name))
  if (never !== undefined) {
    return (
      `« ${never} » est une application que le computer use ne pilote jamais ` +
      "(gestionnaire de mots de passe, terminal, console Ponos)"
    )
  }
  if (background.length === 0 && foreground.length === 0) {
    return "aucune application n'est autorisée au computer use (`[computer]`)"
  }
  const pixels = holdsOneOf(PIXELS, action)
  // What a pixel action may touch is the foreground list alone.
  const allowed = pixels ? foreground : [...background, ...foreground]
  // A process has several names: one of them listed is enough.
  const known = processes.some((name) => isListed(allowed, name)) ? processes : []
  const stranger = [...applications, ...processes].find((name) => !known.includes(name) && !isListed(allowed, name))
  if (stranger !== undefined) {
    const mode = pixels ? "foreground" : "arrière-plan ou premier plan"
    return `« ${stranger} » n'est pas autorisée en mode ${mode} pour \`${action}\` (\`[computer]\`)`
  }
  if (applications.length === 0 && processes.length === 0 && !DISCOVERY.test(action)) {
    return (
      `\`${action}\` ne nomme aucune application autorisée (ni \`app\`, ni un \`pid\` ` +
      "qui en désigne une) : indique l'application visée"
    )
  }
  return ""
}

/** One action, as the journal beside the rules keeps it. */
export interface Action {
  tool: string
  app?: string
  chars?: number
}

/** Its tool, its application, and of what it types the length alone: it may be a password. */
export function entry(tool: string, given: Arguments): Action {
  const [app = pids(given).flatMap(processNames)[0]] = named(given, APPS)
  const typed = strings(given, TYPED)
  return {
    tool: tool.startsWith(PREFIX) ? tool.slice(PREFIX.length) : tool,
    ...(app !== undefined && { app }),
    ...(typed.length > 0 && { chars: Array.from(typed.join("")).length }),
  }
}

/** A line of the journal, as one sentence of the ticket's story. */
export function describe({ tool, app, chars }: Action): string {
  return [tool, app, chars !== undefined && `${chars} caractères`].filter(Boolean).join(" · ")
}

/** Where the actions of a session are written, beside its rules file. */
export function journalPath(rules: string): string {
  return rules.replace(/\.[^./]+$/, "") + ".computer.jsonl"
}
