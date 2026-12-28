/**
 * What the consoles made of fixtures have in common: a real console, on nothing real.
 *
 * `console.ts` is the one the browser tests open, `../demo/demo.ts` the one you open to work on
 * the interface, and the scripts that photograph the console stand on this too. Their data
 * differ — one ticket per gesture to check, against a board drawn to be looked at — and must
 * stay apart, or a prettier demo would move a test. What does not differ is everything around
 * the data, and it is here once: a configuration of its own, a state (`ponos.db`) and a `HOME`
 * in a temporary directory so that nothing reads the state of the console you run for yourself,
 * and a `claude`, a `gh` and a `systemctl` first in the PATH (`stand-ins/`), so that nothing
 * reaches a session, GitHub, the machine's daemon or its keyring.
 *
 * The caller writes the board and the local state (the journal, the bell) between `stage` and
 * the start of the console, because those are written through `@ponos/db` itself, which reads
 * where its state is from the environment `stage` sets: `Seed` is how a board is written there.
 */

import { type ChildProcess, execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs"
import { connect } from "node:net"
import { delimiter, join, resolve } from "node:path"
import { setTimeout as later } from "node:timers/promises"

import type { StreamEvent } from "@ponos/core"
import { configDir, installation } from "@ponos/core/agent"
import {
  type Collection,
  commentTicket,
  createTicket,
  type Database,
  installedKeyring,
  Ledger,
  openDatabase,
  stateDir,
  Vault,
  type Writing,
} from "@ponos/db"

export const ROOT = resolve(import.meta.dirname, "../../..")
const STAND_INS = join(import.meta.dirname, "stand-ins")
/** The `ponos` of this checkout, once `pnpm run build` has made it. */
export const PONOS = join(ROOT, "apps/cli/dist/main.js")

export const said = (text: string) => ({ type: "assistant", message: { content: [{ type: "text", text }] } }) satisfies StreamEvent
export const tool = (name: string, input: Record<string, unknown>) =>
  ({ type: "assistant", message: { content: [{ type: "tool_use", name, input }] } }) satisfies StreamEvent

/** What names an AI provider, its key or its address, in an environment. */
const PROVIDER_VARIABLES = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "OPENROUTER_API_KEY",
]

export interface Staged {
  /** None is a console nobody has claimed. */
  token?: string
  /** Whether the stand-in Claude Code says it is signed in. */
  signed?: boolean
  /** A commit the update check found, for the version at the top right to offer; without one, the checkout is the newest there is. */
  newer?: string
}

/** Everything a console needs around its board, in `here`, and this process's environment pointing at it. */
export function stage(here: string, { token, signed = true, newer = "" }: Staged = {}): void {
  const config = join(here, "config.toml")
  // No desktop notification either: one from a console of fixtures lands on your real desktop,
  // about a ticket that does not exist, linked to the real console's port.
  writeFileSync(config, "[runner]\nauto_update = false\n\n[notify]\ndesktop = false\n")
  const head = execFileSync("git", ["-C", ROOT, "rev-parse", "HEAD"], { encoding: "utf8" }).trim()
  mkdirSync(join(here, "state", "ponos"), { recursive: true })
  writeFileSync(
    join(here, "state", "ponos", "update.json"),
    JSON.stringify({
      checked_at: 0,
      current: head,
      latest: newer || head,
      tag: "",
      behind: newer ? 2 : 0,
      commits: newer ? ["A second change", "A first change"] : [],
    }),
  )
  const bin = join(here, "bin")
  mkdirSync(bin)
  mkdirSync(join(here, "home"))
  const claude = join(STAND_INS, "claude.mjs")
  const answers = `#!/bin/sh\nPONOS_E2E_SIGNED=${signed ? "yes" : "no"} exec "${process.execPath}" "${claude}" "$@"\n`
  writeFileSync(join(bin, "claude"), answers, { mode: 0o755 })
  for (const name of ["gh", "systemctl", "secret-tool"]) copyFileSync(join(STAND_INS, name), join(bin, name))
  // Nor the key of the vault of the console you run for yourself; nor its desktop: with no
  // session bus, even a configuration that turned the notifications back on would have nowhere
  // to post them. Nor its AI providers: a key in the environment configures the provider, and
  // the console then offers what an installation without one does not.
  for (const name of ["PONOS_VAULT_KEY", "DBUS_SESSION_BUS_ADDRESS", ...PROVIDER_VARIABLES]) delete process.env[name]
  Object.assign(process.env, {
    PATH: `${bin}${delimiter}${process.env["PATH"] ?? ""}`,
    HOME: join(here, "home"),
    // Beside the home, not in it: `~/.config/ponos` is what this code takes for the installed one.
    XDG_CONFIG_HOME: join(here, "config"),
    PONOS_CONFIG: config,
    XDG_STATE_HOME: join(here, "state"),
  })
  if (token === undefined) return
  process.env["PONOS_E2E_TOKEN"] = token
  // In the vault of this state, where a secret lives — config.toml holds none.
  const machine = installation()
  const { environment } = machine
  new Vault({ state: stateDir(), config: configDir(machine), environment, keyring: installedKeyring(environment) }).keepOwn({ PONOS_WEB_TOKEN: token })
}

/** The board `stage` pointed at. */
export const openBoard = (): Database => openDatabase(join(stateDir(), "ponos.db"))

/** Wait for whatever listens on that port. */
export async function listening(port: number, child?: ChildProcess): Promise<void> {
  for (;;) {
    if (child && child.exitCode !== null) throw new Error("the console stopped before it listened")
    const socket = connect(port, "127.0.0.1")
    const up = await Promise.race([once(socket, "connect").then(() => true), once(socket, "error").then(() => false)]).catch(() => false)
    socket.destroy()
    if (up) return
    await later(100)
  }
}

/** The console of this checkout on the staged board, in a process of its own. */
export function startConsole(port: number, options: { stdio?: "ignore" | "inherit" } = {}): ChildProcess {
  if (!existsSync(PONOS)) throw new Error("nothing is built: `pnpm run build` first")
  // What the stand-in `claude` reaches the console by, when a conversation has it write.
  const env = { ...process.env, PONOS_E2E_URL: `http://127.0.0.1:${port}` }
  return spawn(process.execPath, [PONOS, "service", "run", "--port", String(port)], { env, stdio: options.stdio ?? "ignore" })
}

/** A page as its author thinks of it: its title, the board's own column names with their values, its body. */
export interface Written extends Readonly<Record<string, Writing>> {
  id: string
  title: string
}

/** A board written into the staged `ponos.db`, the way the console reads it. */
export class Seed {
  readonly board: Database
  readonly ledger: Ledger

  constructor(board: Database) {
    this.board = board
    this.ledger = new Ledger(board, { mask: (text) => text })
  }

  /** `created`, `edited` and `icon` stand beside the columns; the rest is the board's. */
  write(collection: Collection, page: Written, body = ""): void {
    const { id, title, created = "", edited = "", icon = "", ...columns } = page
    if (collection !== "tickets") {
      this.ledger.pages.create(collection, title, columns, id)
      if (body) this.ledger.replace(id, body)
      if (icon) this.ledger.setPicture(id, "icon", { emoji: String(icon) })
      return
    }
    createTicket(this.board, title, { id, ...(created && { created_at: String(created) }) })
    this.ledger.update(id, columns)
    if (body) this.ledger.replace(id, body)
    // Last, because every write above stamps the ticket with the moment it was made.
    if (edited) this.redate("UPDATE tickets SET edited_at = ? WHERE id = ?", String(edited), id)
  }

  /** A comment on a ticket, by default the runner's. */
  say(ticket: string, text: string, { at = "", by = "ponos" } = {}): void {
    const { id } = commentTicket(this.board, ticket, text, { author: by })
    if (at) this.redate("UPDATE ticket_comments SET at = ? WHERE id = ?", at, id)
  }

  /** What a board of fixtures alone does: move into the past what `@ponos/db` stamps with the present. */
  redate(statement: string, ...values: (string | number | null)[]): void {
    this.board.client.prepare(statement).run(...values)
  }
}
