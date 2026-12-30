/**
 * The desktop's applications, for a session that is given them: its MCP server and what it is
 * told — the session's half of `computer.py`. What each call may touch is in `computer.ts`.
 */

import { mkdirSync, readFileSync } from "node:fs"
import { dirname } from "node:path"

import type { Config } from "@ponos/core/agent"
import { writeAtomic } from "@ponos/db"

import { type Action, journalPath, SERVER } from "./computer.ts"
import { isTable } from "./guards/decision.ts"
import { split } from "./guards/shell-words.ts"
import { which } from "./shell.ts"

type Computer = Config["computer"]

/** `[computer] command` as the words a process is started with. */
export function commandWords({ command }: Computer): [string, ...string[]] {
  const [first = SERVER, ...rest] = split(command) ?? []
  return [first, ...rest]
}

/** Whether a session is given it: the switch, an application, the binary, and who is asking. */
export function givesDesktop(computer: Computer, { ticket }: { ticket: boolean }): boolean {
  if (!computer.enabled || computer.background.length + computer.foreground.length === 0) return false
  return (computer.tickets || !ticket) && which(commandWords(computer)[0]) !== ""
}

/** The servers an `--mcp-config` file already gives, none when it does not read. */
export function serversIn(path: string): Record<string, unknown> {
  try {
    const held: unknown = JSON.parse(readFileSync(path, "utf8"))
    const servers = isTable(held) ? held["mcpServers"] : null
    return isTable(servers) ? servers : {}
  } catch {
    return {}
  }
}

/** Write the `--mcp-config` that gives it, with the servers of `base`: a session has one such file. */
export function writeDesktopServer(target: string, computer: Computer, base = ""): string {
  const [command, ...rest] = commandWords(computer)
  const mcpServers = {
    ...(base && serversIn(base)),
    [SERVER]: { type: "stdio", command, args: [...rest, "mcp"] },
  }
  mkdirSync(dirname(target), { recursive: true })
  writeAtomic(target, JSON.stringify({ mcpServers }, null, 2))
  return target
}

/** What the guards' hook wrote of a session's actions, in order. */
export function desktopActions(rules: string): Action[] {
  let written: string
  try {
    written = readFileSync(journalPath(rules), "utf8")
  } catch {
    return []
  }
  return written.split("\n").flatMap((line) => {
    try {
      const one: unknown = JSON.parse(line)
      return isTable(one) ? [one as unknown as Action] : []
    } catch {
      return []
    }
  })
}

/** What a session given it is told: the routing, the lists, and what stays asked. */
export function heldDesktop({ background, foreground }: Computer): string {
  return [
    "# The desktop (computer use)",
    "",
    "You may drive applications of this computer with the tools of the `cua-driver` server. " +
      "It is the last resort — take the most direct tool first:",
    "",
    "1. an API, a CLI or a dedicated MCP server (Gmail, Notion…) when there is one;",
    "2. Claude in Chrome for the web, when the site is allowed there and the action goes through;",
    "3. `cua-driver`, only for a site Claude in Chrome refuses, or a desktop application.",
    "",
    "Read an application through its accessibility tree (`get_window_state` and the " +
      "actions on elements) before any pixel: the tree is exact and does not move the " +
      "user's mouse. Work in the background; the user's mouse and keyboard stay theirs.",
    "",
    ...(background.length > 0
      ? [`- Background (accessibility only, no keyboard, no click by coordinates): ${background.join(", ")}`]
      : []),
    ...(foreground.length > 0 ? [`- Foreground (pixels and keyboard too): ${foreground.join(", ")}`] : []),
    "- Never, whatever is asked: a password manager, a terminal, Ponos's own console. " +
      "Any other application is refused before it is touched.",
    "",
    "The rules of the browsers and of the accounts hold here as everywhere: the right " +
      "browser (Cardona or Hermez), checked by what it shows, the right account, no " +
      "cross-posting. Nothing is published, sent or paid without an explicit agreement: " +
      "prepare a draft, say where it is, stop before the button. What you type is not " +
      "kept in the journal, only its length; each action is.",
  ].join("\n")
}
