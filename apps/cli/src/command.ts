/** `ponos …`: the line read, the verb found, its exit code — `__main__.main`. */

import { readdirSync } from "node:fs"
import { join } from "node:path"

import { closeJournal, openJournal } from "@ponos/daemon/log.js"
import { version } from "@ponos/daemon/version.js"
import { DatabaseError, privateDir, RealStateRefused, tighten } from "@ponos/db"

import { parse, type Values } from "./arguments.ts"
import { PONOS } from "./commands.ts"
import { comment, edit, fix, move, on, schedule } from "./commands/acting.ts"
import { diagnose, list, projects, schedules, subtypes } from "./commands/board.ts"
import { clean } from "./commands/cleaning.ts"
import { computer, hook, mcpList, mcpRevoke, mcpToken, open, tailnet, totp } from "./commands/connections.ts"
import { config, doctor, notify } from "./commands/diagnosis.ts"
import { pause, resume, stop } from "./commands/halting.ts"
import { exported, imported, migrateCheck, migrateExport, migrateImport } from "./commands/moving.ts"
import { chat, chats, history } from "./commands/past.ts"
import { logs, show } from "./commands/reading.ts"
import { daemon, run } from "./commands/scheduling.ts"
import * as service from "./commands/service.ts"
import { status } from "./commands/status.ts"
import { unported } from "./commands/unported.ts"
import * as vault from "./commands/vault.ts"
import { Here } from "./here.ts"
import { secretsOutOfConfig } from "./secrets.ts"
import { complain, Exit, say } from "./terminal.ts"
import { welcome } from "./welcome.ts"

type Does = (here: Here, given: Values) => number | Promise<number>

/** The commands that are another ticket's, said rather than left out of the help. */
const later = (verb: string, ticket: string): [string, Does] => [verb, () => unported(verb, ticket)]

const DOES: ReadonlyMap<string, Does> = new Map<string, Does>([
  ["run", run],
  ["daemon", daemon],
  ["list", list],
  ["schedules", schedules],
  ["subtypes", subtypes],
  ["diagnose", diagnose],
  ["projects", projects],
  ["history", history],
  ["chats", chats],
  ["chat", chat],
  ["show", show],
  ["move", move],
  ["fix", fix],
  ["stop", stop],
  ["pause", pause],
  ["resume", resume],
  ["schedule", schedule],
  ["comment", comment],
  ["on", on],
  ["edit", edit],
  ["status", status],
  ["logs", logs],
  ["config", config],
  ["notify", notify],
  ["open", open],
  ["service on", service.on],
  ["service off", service.off],
  ["service status", service.status],
  ["service run", service.run],
  ["mcp token", mcpToken],
  ["mcp revoke", mcpRevoke],
  ["mcp list", mcpList],
  ["hook", hook],
  ["vault list", vault.list],
  ["vault set", vault.set],
  ["vault rm", vault.remove],
  ["vault rotate", vault.rotate],
  ["machine totp", totp],
  ["computer", computer],
  ["tailscale", tailnet],
  ["clean", clean],
  ["doctor", doctor],
  ["export", exported],
  ["import", imported],
  ["migrate check", migrateCheck],
  ["migrate export", migrateExport],
  ["migrate import", migrateImport],
  later("update", "PON-879"),
  later("extras", "PON-879"),
])

/** The verbs of the line, the one meant when none is said included. */
export function verbOf(path: readonly string[]): string {
  const command = PONOS.verbs?.commands.find(({ name }) => name === path[0])
  const meant = path.length === 1 ? command?.otherwise : undefined
  return [...path, ...(meant ? [meant] : [])].join(" ")
}

/** Every line the command takes, for a test: each one leads somewhere. */
export const HANDLED: readonly string[] = [...DOES.keys()]

/** One launch: its exit code. What it opened is closed, so that nothing keeps the process alive. */
export async function ponos(argv: readonly string[]): Promise<number> {
  // argparse leaves two columns at the edge of the terminal, and so does `help.ts`.
  const width = Number(process.env["COLUMNS"]) || process.stdout.columns || 80
  const here = new Here()
  try {
    // First, as the Python: a checkout never touches the state of the installed Ponos.
    privateState(here)
    secretsOutOfConfig(here)
    const read = parse(PONOS, argv, width)
    if ("code" in read) {
      if (read.version) say(`ponos ${version()}`)
      else (read.code === 0 ? process.stdout : process.stderr).write(read.text)
      return read.code
    }
    if (read.path.length === 0) {
      welcome(here)
      return 0
    }
    openJournal({ state: () => here.state, mask: (text) => here.vault().masking.mask(text) })
    const verb = verbOf(read.path)
    const act = DOES.get(verb)
    if (!act) throw new Error(`no code for \`ponos ${verb}\``)
    return await act(here, read.values)
  } catch (error) {
    if (error instanceof Exit) complain(error.message)
    else if (error instanceof RealStateRefused) complain(`ponos: ${error.message}`)
    // Most often a base written by a newer Ponos: a line with what to do, not a trace.
    else if (error instanceof DatabaseError) complain(`error: ${error.message}`)
    else throw error
    if (error instanceof Exit) return error.code
    return error instanceof RealStateRefused ? 2 : 1
  } finally {
    closeJournal()
    here.close()
  }
}

/**
 * The state directory and the folders at its top closed to other accounts: what is under them
 * cannot be read then, whatever its mode. One level, cheap enough for each launch.
 */
function privateState({ state }: Here): void {
  try {
    privateDir(state)
    for (const entry of readdirSync(state, { withFileTypes: true })) if (entry.isDirectory()) tighten(join(state, entry.name))
  } catch {
    // A read-only state: whoever writes to it will say so.
  }
}
