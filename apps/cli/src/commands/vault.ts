/**
 * `ponos vault`: Ponos's own vault, from a terminal — the vault's half of `commands/connections.py`.
 *
 * Never a value on the command line, where `ps` shows it to every user of the machine and the
 * shell keeps it; and never one printed.
 */

import { readFileSync } from "node:fs"
import { userInfo } from "node:os"
import { createInterface } from "node:readline"

import { trim } from "@ponos/core"
import {
  encodedKey,
  type EntryKind,
  type EntryValues,
  EVERY,
  isDatabaseFailure,
  isEntryKind,
  normalizedName,
  NoSuchEntry,
  Refused,
  VaultError,
} from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, dim, ok, RESET, say, title, warn, YELLOW } from "../terminal.ts"
import { asked, isYes } from "./halting.ts"

const who = () => `cli:${userInfo().username}`

/** The projects an entry is granted to, as they are said. */
const grantedTo = (projects: readonly string[]) => (projects.includes(EVERY) ? "every project" : projects.join(", "))

/** Whether the vault itself failed, rather than what was asked of it. */
export const isVaultFault = (error: unknown): error is Error =>
  error instanceof VaultError || isDatabaseFailure(error) || (error instanceof Error && "syscall" in error)

/** What the vault refuses, said in a line; its exit code. */
async function answering(act: () => number | Promise<number>): Promise<number> {
  try {
    return await act()
  } catch (error) {
    if (error instanceof Refused) bad(`${error.field}: ${error.message}`)
    else if (error instanceof NoSuchEntry) bad(error.message)
    else if (isVaultFault(error)) bad(`the vault: ${error.message}`)
    else throw error
    return 1
  }
}

export const list = (here: Here): Promise<number> =>
  answering(() => {
    const vault = here.vault()
    const entries = vault.entries()
    title("Vault")
    say(`  key: ${vault.keys.whereabouts().where || "none yet — drawn with the first entry"}`)
    if (entries.length === 0) say("  no entry yet — ponos vault set NAME --project PROJECT")
    for (const { kind, last_used, name, print, projects, url, url_variable } of entries) {
      const granted = grantedTo(projects) || `${YELLOW}no project${RESET}`
      const used = dim(`used: ${last_used || "never"}`)
      say(`  ${name.padEnd(24)} ${kind.padEnd(6)} ${granted}${print && ` ${dim(print)}`}  ${used}`)
      if (url) say(`  ${"".padEnd(24)} ${dim(`${url_variable}: ${url}`)}`)
    }
    return 0
  })

export const set = (here: Here, given: Values): Promise<number> =>
  answering(async () => {
    const vault = here.vault()
    const typed = given.text("name") ?? ""
    // `umami login` is UMAMI_LOGIN, as the entry is written.
    const name = normalizedName(typed) || typed
    const projects = given.flag("all_projects") ? [EVERY] : given.texts("project")
    const [description, expires, url] = [given.text("description"), given.text("expires"), given.text("url")]
    const known = vault.entries().find((entry) => entry.name === name)
    const wanted = known?.kind ?? given.text("kind") ?? "token"
    const kind = isEntryKind(wanted) ? wanted : "token"
    const values = await valueOf(kind)
    if (known) {
      const change = {
        values,
        ...(projects?.length && { projects }),
        ...(description !== undefined && { description }),
        ...(expires !== undefined && { expires }),
        ...(url !== undefined && { url }),
      }
      vault.change(name, change, who())
      ok(`${name}: value replaced`)
      return 0
    }
    const made = vault.create(
      { name, kind, values, projects: projects ?? [], description: description ?? "", expires: expires ?? "", url: url ?? "" },
      who(),
    )
    ok(`${made.name}: kept, for ${grantedTo(made.projects) || "no project yet"}`)
    say(dim(`  a session sees ${made.variables.join(", ")}`))
    return 0
  })

export const remove = (here: Here, given: Values): Promise<number> =>
  answering(async () => {
    const name = given.text("name") ?? ""
    if (!given.flag("yes")) {
      if (!process.stdin.isTTY) {
        bad("removing an entry is for good: --yes to say so without a terminal")
        return 1
      }
      if (!(await isYes(`remove ${name} for good? [y/N] `))) return 1
    }
    here.vault().revoke(name, who())
    ok(`${name}: removed`)
    return 0
  })

export const rotate = (here: Here): Promise<number> =>
  answering(() => {
    const { entries, key } = here.vault().rotate()
    ok(`${entries} entr${entries === 1 ? "y" : "ies"} sealed again under a new key — the old one opens nothing`)
    if (key.source === "env") {
      warn("PONOS_VAULT_KEY gave the old key: set it to this one before Ponos starts again")
      say(`\n  ${encodedKey(key.raw)}\n`)
    } else say(dim(`  kept in ${key.where}`))
    return 0
  })

// -- a value, read ---------------------------------------------------------

/** On stdin: the value; for a login, its user on the first line and its password on the second. */
async function valueOf(kind: EntryKind): Promise<EntryValues> {
  if (!process.stdin.isTTY) {
    const given = readFileSync(0, "utf8")
    if (kind !== "login") return { value: given }
    const [user = "", ...password] = given.split("\n")
    return { user: trim(user), password: trim(password.join("\n")) }
  }
  if (kind === "login") return { user: trim(await asked("user: ")), password: await hidden("password: ") }
  if (kind === "note") {
    complain("the note, then Ctrl-D:")
    return { value: readFileSync(0, "utf8") }
  }
  return { value: await hidden("value (not shown): ") }
}

/** A line typed without being shown. */
function hidden(question: string): Promise<string> {
  process.stderr.write(question)
  // A terminal of its own that writes nowhere: what is typed is echoed by readline, or by nobody.
  const lines = createInterface({ input: process.stdin, terminal: true })
  return new Promise((answered, left) => {
    lines.once("line", (line) => {
      answered(line)
      lines.close()
    })
    lines.once("SIGINT", () => {
      lines.close()
      process.kill(process.pid, "SIGINT")
    })
    lines.once("close", () => {
      process.stderr.write("\n")
      left(new VaultError("nothing was typed"))
    })
  })
}
