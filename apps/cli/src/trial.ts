#!/usr/bin/env node
/**
 * A version tried on a copy of somebody's Ponos, before it is put in use.
 *
 *     .node/bin/node dist/trial.js            # the state and the configuration of this account
 *     .node/bin/node dist/trial.js --backup <directory>   # and leave a copy of both there first
 *
 * Importing the code says that it starts, not that it opens *this* board, with these
 * migrations behind it, this configuration and this vault. So the whole is copied, and the
 * commands a person would type are run on the copy: the board is read, the vault opened, the
 * console served and asked for a page. Then what the copy holds is counted against the
 * original, which is only ever read.
 *
 * No daemon is started on the copy: it would run its tickets a second time. Whoever puts the
 * version in use looks at the daemon then, and goes back if it does not hold.
 *
 * One program for every road a version arrives by: the last Python version's `ponos update
 * --node`, an update, and the image's first start on the volumes of an older one
 * — which has nobody to copy them before it, and asks for `--backup`.
 */

import { type ChildProcess, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs"
import { createServer } from "node:net"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { backup, DatabaseSync } from "node:sqlite"
import { setTimeout as pause } from "node:timers/promises"
import { parseArgs } from "node:util"

import { configDir, configPath, type Installation, installation, TRIAL_VARIABLE } from "@ponos/core/agent"

/** What nobody would forgive to find shorter: the rest is a cache, a hold or a sign-in. */
const KEPT = [
  "board_comments",
  "board_pages",
  "chats",
  "conversation_pages",
  "conversation_threads",
  "history",
  "hooks",
  "ideas",
  "images",
  "library_files",
  "memories",
  "project_settings",
  "runs",
  "skills",
  "spending",
  "ticket_comments",
  "ticket_results",
  "tickets",
  "workflows",
]
/** The databases of a state directory. */
const DATABASES = ["ponos.db", "vault.db"]
/** In seconds: a console that has not answered by then does not start. */
const PATIENCE = 45

class Failed extends Error {}

async function copied(from: string, to: string): Promise<void> {
  const source = new DatabaseSync(from, { readOnly: true })
  try {
    await backup(source, to)
  } finally {
    source.close()
  }
}

function counted(path: string): { sound: boolean; rows: Record<string, number> } {
  const database = new DatabaseSync(path, { readOnly: true })
  try {
    const there = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => name))
    const rows = KEPT.filter((table) => there.has(table)).map((table) => {
      const said = database.prepare(`SELECT count(*) AS held FROM ${table}`).get()
      return [table, Number(said?.["held"])] as const
    })
    const sound = database.prepare("PRAGMA integrity_check").get()?.["integrity_check"] === "ok"
    return { sound, rows: Object.fromEntries(rows) }
  } finally {
    database.close()
  }
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  server.close()
  return typeof address === "object" && address ? address.port : 0
}

const lastLine = (text: string): string => text.trim().split("\n").at(-1) ?? ""

/** `ponos` as it would run once in use, on the copy. */
class Trial {
  readonly #main = join(import.meta.dirname, "main.js")
  readonly #environment: NodeJS.ProcessEnv
  /** Where the console on the copy writes the token it draws. */
  readonly #token: string

  constructor(folder: string) {
    this.#token = join(folder, "state", "ponos", "web", "token")
    this.#environment = {
      ...process.env,
      XDG_STATE_HOME: join(folder, "state"),
      XDG_CONFIG_HOME: join(folder, "config"),
      [TRIAL_VARIABLE]: "1",
      PONOS_CONFIG: undefined,
    }
  }

  says(...words: string[]): void {
    const done = spawnSync(process.execPath, [this.#main, ...words], {
      env: this.#environment,
      encoding: "utf8",
      timeout: PATIENCE * 1000,
    })
    if (done.status === 0) return
    throw new Failed(`\`ponos ${words.join(" ")}\` fails: ${lastLine(done.stderr || done.stdout) || (done.error?.message ?? done.signal)}`)
  }

  async serves(): Promise<void> {
    const port = await freePort()
    const words = [this.#main, "service", "run", "--host", "127.0.0.1", "--port", String(port)]
    const console = spawn(process.execPath, words, { env: this.#environment, stdio: ["ignore", "pipe", "pipe"] })
    let said = ""
    for (const stream of [console.stdout, console.stderr]) stream.on("data", (part: Buffer) => (said += part.toString()))
    try {
      if (!(await answers(`http://127.0.0.1:${port}/healthz`, console))) {
        throw new Failed(`its console does not answer: ${lastLine(said) || "it said nothing"}`)
      }
      const token = existsSync(this.#token) ? readFileSync(this.#token, "utf8").trim() : ""
      const page = await fetch(`http://127.0.0.1:${port}/`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      // A token set by its owner is not read here: the page that asks for it, a 401, is a page.
      const drawn = page.ok || (!token && page.status === 401)
      if (!drawn || !(await page.text()).includes("<html")) throw new Failed(`its console has no page (${page.status})`)
    } finally {
      if (console.exitCode === null) {
        console.kill()
        await Promise.race([once(console, "exit"), pause(5000).then(() => console.kill("SIGKILL"))])
      }
    }
  }
}

async function answers(address: string, console: ChildProcess): Promise<boolean> {
  for (let asked = 0; asked < PATIENCE * 4 && console.exitCode === null; asked += 1) {
    try {
      if ((await fetch(address, { signal: AbortSignal.timeout(2000) })).ok) return true
    } catch {
      // Not listening yet.
    }
    await pause(250)
  }
  return false
}

/** The databases and the configuration, as they are now. */
async function copyOf({ state, machine }: { state: string; machine: Installation }, databases: string, settings: string): Promise<void> {
  for (const name of DATABASES.filter((one) => existsSync(join(state, one)))) {
    await copied(join(state, name), join(databases, name))
    chmodSync(join(databases, name), 0o600)
  }
  const config = configDir(machine)
  if (existsSync(config)) {
    const files = readdirSync(config, { withFileTypes: true }).filter((entry) => entry.isFile())
    for (const { name } of files) copyFileSync(join(config, name), join(settings, name))
  }
  // PONOS_CONFIG may name it elsewhere.
  if (existsSync(configPath(machine))) copyFileSync(configPath(machine), join(settings, "config.toml"))
}

/** The same, kept in `folder`: renamed there once whole, and left alone when it is there already. */
async function backUp(state: string, machine: Installation, folder: string): Promise<void> {
  if (existsSync(folder)) return
  const partial = `${folder}.partial`
  rmSync(partial, { recursive: true, force: true })
  mkdirSync(join(partial, "config"), { recursive: true, mode: 0o700 })
  await copyOf({ state, machine }, partial, join(partial, "config"))
  renameSync(partial, folder)
}

/** Try this version on a copy of `state` and `config`; what it found there. */
async function tried(state: string, machine: Installation): Promise<string> {
  mkdirSync(dirname(state), { recursive: true })
  // Beside the state, whose disk has room for it, and outside it: nothing there is ours.
  const folder = mkdtempSync(join(dirname(state), "ponos-trial-"))
  try {
    const [itsState, itsConfig] = [join(folder, "state", "ponos"), join(folder, "config", "ponos")]
    for (const made of [itsState, itsConfig]) mkdirSync(made, { recursive: true, mode: 0o700 })
    await copyOf({ state, machine }, itsState, itsConfig)
    const trial = new Trial(folder)
    trial.says("--version")
    if (existsSync(join(itsConfig, "config.toml"))) {
      trial.says("list")
      trial.says("vault", "list")
      await trial.serves()
    }
    const board = join(state, "ponos.db")
    if (!existsSync(board)) return "it starts, with no board to open yet"
    const [before, after] = [counted(board), counted(join(itsState, "ponos.db"))]
    if (!after.sound) throw new Failed("the copy of the board is damaged once opened")
    for (const [table, held] of Object.entries(before.rows)) {
      const left = after.rows[table] ?? 0
      if (left < held) throw new Failed(`${table} goes from ${held} to ${left} on the copy of the board`)
    }
    return `it opens a copy of this board: ${before.rows["tickets"] ?? 0} ticket(s), and its console answers`
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const base = process.env["XDG_STATE_HOME"] || join(homedir(), ".local", "state")
const { values: given } = parseArgs({ options: { backup: { type: "string" } } })
try {
  const state = join(base, "ponos")
  if (given.backup) await backUp(state, installation(), given.backup)
  console.log(await tried(state, installation()))
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
