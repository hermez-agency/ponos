/**
 * Ponos moved whole to another machine — a laptop to a server, and back — `migration.py`.
 *
 * `ponos export` is what a person carries to a drawer: by category, merged on arrival, and
 * never a secret. Moving the one installation that runs your tickets is another thing. The
 * machine that arrives must be the one that left, its vault included, or the first morning on
 * the server is spent typing the tokens again. So this is **the files themselves**: `ponos.db`
 * and `vault.db` copied by SQLite while nobody writes them, the vault's key beside them, the
 * files the pages and the library carried, and `config.toml`. One `.tar.gz`, private from its
 * first byte, that holds every secret: it is carried and deleted, not kept.
 *
 * **What stays behind is what the other machine makes again**: the clones, the logs, the
 * caches. The worktrees are the one thing that could hold work nobody pushed, so `check` lists
 * those rather than carrying them.
 *
 * **Only between two quiet machines.** The export refuses while a session runs or the daemon
 * holds its place. The import refuses while the daemon or the console of its machine is up,
 * since both hold `ponos.db` open; and it leaves Ponos *paused*: the person decides when the
 * second one starts.
 *
 * **Some of the configuration belongs to the machine**: where the clones live, what the console
 * listens on, its desktop and its browser profiles keep the values of the machine arrived on. A
 * project's `path` that leads nowhere there is dropped when GitHub can give its clone back; one
 * without a repository keeps it, and `check` says which have to be copied by hand.
 *
 * **What was replaced is kept**, in `before-migration-<moment>/` in the state directory: an
 * import is undone by moving it back.
 */

import {
  closeSync,
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs"
import { connect } from "node:net"
import { basename, dirname, join } from "node:path"
import { DatabaseSync, type SQLOutputValue } from "node:sqlite"
import { pipeline } from "node:stream/promises"
import { isDeepStrictEqual } from "node:util"

import { PROPERTIES, trim } from "@ponos/core"
import { ConfigError, type Environment, expanded, type Installation, type Parsed, readRaw, section, type Writable } from "@ponos/core/agent"
import {
  beginPause,
  type ConfigChange,
  ConfigFile,
  dated,
  dayAndTime,
  type Database,
  DatabaseError,
  decodedKey,
  encodedKey,
  openDatabase,
  openPrivate,
  privateDir,
  record,
  scheduler,
  spelled,
  stamp,
  type Vault,
  VaultError,
  writePrivate,
} from "@ponos/db"

import { git, isRepository } from "./git/repository.ts"
import { NotATar, tarred, type TarFile, untarred } from "./tar.ts"

const KIND = "ponos-migration"
const FORMAT = 1

const MANIFEST = "manifest.json"
const DATABASE = "ponos.db"
const VAULT = "vault.db"
export const KEY = "vault.key"
const CONFIG = "config.toml"
/** Beside the databases in the state directory, carried as they are. */
const FOLDERS = ["page-files", "library", "images"]
const FILES = ["channels.json"]

/** What belongs to the machine rather than to the person: kept from the one arrived on. */
const MACHINE_KEYS = [
  ["runner", "workspace_root"],
  ["web", "host"],
  ["web", "port"],
  ["web", "url"],
  ["install", "extras"],
] as const
const MACHINE_TABLES = ["machine", "browsers"]

/**
 * The names a ticket's text used for the browsers before Playwright MCP. A recurrence, a page or
 * a skill that still says one of them sends a session after a browser the server does not have.
 */
const OUTDATED =
  /device[ _-]?id|claude[ -]in[ -]chrome|mcp__claude-in-chrome|list_connected_browsers|select_browser|switch_browser|navigateurs-chrome|google-chrome(?:-stable)?/gi

/** The page properties a project says its clone and its repository with. */
const PATHS = ["Path", "path"]
const REPOSITORIES = ["github", "Repository", "repo"]

const COUNTED = ["tickets", "board_pages", "memories", "skills"]

/** A migration that cannot be made, said in words a person can act on. */
export class MigrationError extends Error {}

/** The installation that leaves, or that is arrived on. */
export interface MigrationDesk {
  state: string
  file: ConfigFile
  vault: Vault
  machine: Installation
  version: string
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export const migrationName = (at = new Date()): string => `ponos-migration-${dated(at)}.tar.gz`

/**
 * The IANA name of this machine's timezone, "" when it cannot be told: what an hour written in a
 * recurrence is read in. The name as the system writes it, which the archive carries.
 */
export function timezoneName({ environment }: { environment: Environment }): string {
  let named = (environment["TZ"] ?? "").replace(/^:+/, "")
  try {
    if (!named) named = realpathSync("/etc/localtime").split("zoneinfo/", 2)[1] ?? ""
    return named && new Intl.DateTimeFormat("en", { timeZone: named }) ? named : ""
  } catch {
    return ""
  }
}

// -- what stands in the way ------------------------------------------------------------

export interface Worktree {
  name: string
  branch: string
  /** `uncommitted` holds changes, `unpushed` commits no remote has. */
  state: "clean" | "uncommitted" | "unpushed" | "unreadable"
}

/** The tickets' worktrees on this machine, and whether one holds work nobody pushed. */
export async function keptWorktrees(state: string): Promise<Worktree[]> {
  const root = join(state, "worktrees")
  const found = existsSync(root) ? readdirSync(root).toSorted() : []
  const folders = found.filter((name) => statSync(join(root, name), { throwIfNoEntry: false })?.isDirectory())
  return Promise.all(
    folders.map(async (name): Promise<Worktree> => {
      const [branch, status, ahead] = await Promise.all([
        git(["rev-parse", "--abbrev-ref", "HEAD"], join(root, name), { timeout: 30 }),
        git(["status", "--porcelain"], join(root, name), { timeout: 60 }),
        git(["rev-list", "--count", "HEAD", "--not", "--remotes"], join(root, name), { timeout: 60 }),
      ])
      if (!branch.ok || !status.ok || !ahead.ok) return { name, branch: "", state: "unreadable" }
      if (status.out) return { name, branch: branch.out, state: "uncommitted" }
      return { name, branch: branch.out, state: ["", "0"].includes(ahead.out) ? "clean" : "unpushed" }
    }),
  )
}

/** Whether a console listens on this machine's port, and so holds `ponos.db` open. */
export function consoleAnswers(port: number): Promise<boolean> {
  return new Promise((answered) => {
    const asking = connect({ host: "127.0.0.1", port, timeout: 500 })
    const said = (yes: boolean) => () => {
      asking.destroy()
      answered(yes)
    }
    asking.once("connect", said(true)).once("error", said(false)).once("timeout", said(false))
  })
}

/** What stops an export now, one sentence each; none when nothing does. */
export function blockers(state: string, running: readonly string[]): string[] {
  const daemon = scheduler(state)
  return [
    ...running.map((label) => `a session is running: ${label}`),
    ...(daemon?.pid
      ? [
          `the daemon is running (pid ${daemon.pid}): \`ponos service off\` here, ` +
            "`supervisorctl stop daemon` in the container",
        ]
      : []),
  ]
}

// -- what to look at again on the other side ---------------------------------------------

export interface Recurrence {
  title: string
  cadence: string
  day: string
  at: string
  active: boolean
  /** What in its mission names the browsers of before. */
  outdated: string[]
}

/** A page, a skill or a memory that still names the browsers of before. */
export interface Mention {
  kind: string
  title: string
  words: string[]
}

/** A project whose clone GitHub cannot give back. */
export interface ByHand {
  name: string
  path: string
}

export interface ToLookAt {
  byHand: ByHand[]
  recurrences: Recurrence[]
  mentions: Mention[]
}

export function outdatedWords(text: string): string[] {
  return [...new Set((text.match(OUTDATED) ?? []).map((word) => word.toLowerCase()))].toSorted()
}

const textOf = (value: unknown): string => {
  if (value instanceof Uint8Array) return Buffer.from(value).toString("utf8")
  return value ? String(value) : ""
}
const properties = (raw: SQLOutputValue | undefined) => record(textOf(raw) || "{}") ?? {}

export function toLookAt(client: DatabaseSync): ToLookAt {
  const rows = (sql: string) => client.prepare(sql).all()
  const recurrences = rows(
    "SELECT title, properties, body FROM board_pages WHERE collection = 'schedules' AND trashed = 0 ORDER BY title",
  ).map((row): Recurrence => {
    const said = properties(row["properties"])
    const of = (name: keyof typeof PROPERTIES) => textOf(said[PROPERTIES[name]])
    return {
      title: textOf(row["title"]),
      cadence: of("cadence"),
      day: of("day"),
      at: of("at"),
      active: Boolean(said[PROPERTIES.active]),
      outdated: outdatedWords(`${textOf(row["body"])}\n${of("on")}`),
    }
  })
  const pages = rows(
    "SELECT collection, title, body FROM board_pages WHERE collection IN ('context', 'agents', 'projects', 'goals')" +
      " AND trashed = 0 ORDER BY collection, title",
  ).map((row) => ({ kind: textOf(row["collection"]), title: textOf(row["title"]), words: outdatedWords(textOf(row["body"])) }))
  const files = rows(
    "SELECT skills.name, skill_files.content FROM skill_files JOIN skills ON skills.id = skill_files.skill ORDER BY skills.name",
  )
  const skills = [...Map.groupBy(files, (row) => textOf(row["name"]))].map(([title, held]) => ({
    kind: "skill",
    title,
    words: outdatedWords(held.map((row) => textOf(row["content"])).join("\n")),
  }))
  const memories = rows("SELECT text, status FROM memories ORDER BY id")
    .filter((row) => row["status"] !== "rejected")
    .map((row) => textOf(row["text"]))
    .map((text) => ({ kind: "memory", title: Array.from(text).slice(0, 80).join(""), words: outdatedWords(text) }))
  const byHand = rows(
    "SELECT title, properties FROM board_pages WHERE collection = 'projects' AND trashed = 0 ORDER BY title",
  ).flatMap((row): ByHand[] => {
    const said = properties(row["properties"])
    const path = PATHS.map((name) => textOf(said[name])).find(Boolean)
    return path && !REPOSITORIES.some((name) => said[name]) ? [{ name: textOf(row["title"]), path }] : []
  })
  return { byHand, recurrences, mentions: [...pages, ...skills, ...memories].filter(({ words }) => words.length > 0) }
}

function countsOf(client: DatabaseSync): Record<string, number> {
  return Object.fromEntries(
    COUNTED.map((table) => [table, Number(client.prepare(`SELECT COUNT(*) AS found FROM ${table}`).get()?.["found"])]),
  )
}

// -- export ------------------------------------------------------------------------------

/** A copy SQLite makes of itself — whole, whatever is still in its `-wal`. */
function copyDatabase(client: DatabaseSync, target: string): void {
  // Private before SQLite writes a byte into it.
  closeSync(openPrivate(target, "w"))
  client.prepare("VACUUM INTO ?").run(target)
}

export interface Packed {
  carried: string[]
}

/** The file, or the folder and all it holds, under that name. */
function* members(path: string, name: string): Generator<TarFile> {
  const found = statSync(path)
  const said = { name, mode: found.mode, modified: found.mtimeMs / 1000 }
  if (found.isFile()) {
    yield { ...said, content: { path, size: found.size } }
  } else if (found.isDirectory()) {
    yield { ...said, content: null }
    for (const inside of readdirSync(path).toSorted()) yield* members(join(path, inside), `${name}/${inside}`)
  }
}

const own = (name: string, text: string): TarFile => ({
  name,
  mode: 0o600,
  modified: Date.now() / 1000,
  content: Buffer.from(text),
})

/** Write this Ponos, whole, to `target` — refused while anything could still write it. */
export async function pack(desk: MigrationDesk, board: Database, target: string, running: readonly string[] = []): Promise<Packed> {
  const { file, machine, state, vault, version } = desk
  const stopped = blockers(state, running)
  if (stopped.length > 0) throw new MigrationError(stopped.join("; "))
  let key: Buffer | null = null
  try {
    if (vault.exists) key = vault.keys.found()?.raw ?? null
  } catch (error) {
    if (!(error instanceof VaultError)) throw error
    throw new MigrationError(`the vault's key cannot be read: ${error.message}`, { cause: error })
  }
  if (vault.exists && !key) throw new MigrationError("the vault has no key on this machine: it could not be opened there")
  const scratch = mkdtempSync(join(privateDir(state), ".migration-"))
  const writing = join(dirname(target), `.${basename(target)}.${process.pid}`)
  try {
    copyDatabase(board.client, join(scratch, DATABASE))
    const carried: [path: string, name: string][] = [[join(scratch, DATABASE), DATABASE]]
    if (vault.exists) {
      const original = new DatabaseSync(vault.path, { readOnly: true })
      try {
        copyDatabase(original, join(scratch, VAULT))
      } finally {
        original.close()
      }
      carried.push([join(scratch, VAULT), VAULT])
    }
    for (const name of [...FOLDERS, ...FILES]) if (existsSync(join(state, name))) carried.push([join(state, name), name])
    if (existsSync(file.path)) carried.push([file.path, CONFIG])
    const names = [...carried.map(([, name]) => name), ...(key ? [KEY] : [])]
    const manifest = {
      kind: KIND,
      format: FORMAT,
      ponos: version,
      created: stamp(),
      timezone: timezoneName(machine),
      counts: countsOf(board.client),
      carried: names,
    }
    const files = function* (): Generator<TarFile> {
      yield own(MANIFEST, JSON.stringify(manifest, null, 2))
      if (key) yield own(KEY, encodedKey(key))
      for (const [path, name] of carried) yield* members(path, name)
    }
    await pipeline(tarred(files()), createWriteStream("", { fd: openPrivate(writing, "w") }))
    renameSync(writing, target)
    return { carried: names }
  } catch (error) {
    throw new MigrationError(`cannot write ${target}: ${reason(error)}`, { cause: error })
  } finally {
    rmSync(writing, { force: true })
    rmSync(scratch, { recursive: true, force: true })
  }
}

// -- import ------------------------------------------------------------------------------

function isAllowed(name: string): boolean {
  const parts = name.split("/")
  const [first = ""] = parts
  if (parts.some((part) => ["", ".", ".."].includes(part))) return false
  return FOLDERS.includes(first) || (parts.length === 1 && [MANIFEST, DATABASE, VAULT, KEY, CONFIG, ...FILES].includes(first))
}

/** Every member written under `into`, refused unless it is one a migration writes. */
async function extract(source: string, into: string): Promise<void> {
  for await (const { body, kind, name } of untarred(createReadStream(source))) {
    if (!isAllowed(name) || kind === "other") throw new MigrationError(`the archive holds ${name}, which no migration writes`)
    const target = join(into, name)
    privateDir(kind === "folder" ? target : dirname(target))
    if (kind === "file") await pipeline(body, createWriteStream("", { fd: openPrivate(target, "w") }))
  }
}

/** The archive's files under `into`, checked one by one; its manifest. */
async function unpackedInto(source: string, into: string, version: string): Promise<Record<string, unknown>> {
  try {
    await extract(source, into)
  } catch (error) {
    if (error instanceof MigrationError || !(error instanceof NotATar || (error instanceof Error && "code" in error))) throw error
    throw new MigrationError(`${source} cannot be read as a migration archive: ${error.message}`, { cause: error })
  }
  const path = join(into, MANIFEST)
  const manifest = existsSync(path) ? record(readFileSync(path, "utf8")) : null
  if (!manifest) throw new MigrationError(`${source} has no manifest: it is not an archive of \`ponos migrate export\``)
  const { format, kind, ponos = "?" } = manifest
  if (kind !== KIND) throw new MigrationError(`${source} is not an archive of \`ponos migrate export\``)
  if (typeof format !== "number" || !Number.isInteger(format) || format > FORMAT) {
    throw new MigrationError(
      `this archive was written by Ponos ${String(ponos)}, in a format this ` +
        `Ponos (${version}) does not read — update it, then import again`,
    )
  }
  if (!existsSync(join(into, DATABASE))) throw new MigrationError("the archive holds no ponos.db")
  return manifest
}

const less = (said: Record<string, unknown>, names: readonly string[]) =>
  spelled(Object.fromEntries(Object.entries(said).filter(([name]) => !names.includes(name))))

/** Forget the clones' paths that lead nowhere here, for projects GitHub can clone again. */
function dropPaths(client: DatabaseSync, home: string): string[] {
  const dropped: string[] = []
  const leadsNowhere = (path: unknown) => Boolean(path) && !isRepository(expanded(textOf(path), home))
  const cloned = new Set<string>()
  for (const row of client.prepare("SELECT id, title, properties FROM board_pages WHERE collection = 'projects'").all()) {
    const [id, said] = [textOf(row["id"]), properties(row["properties"])]
    if (!REPOSITORIES.some((name) => said[name])) continue
    cloned.add(id)
    const stale = PATHS.filter((name) => leadsNowhere(said[name]))
    if (stale.length === 0) continue
    client.prepare("UPDATE board_pages SET properties = ? WHERE id = ?").run(less(said, stale), id)
    dropped.push(textOf(row["title"]) || id)
  }
  for (const row of client.prepare("SELECT project, name, settings FROM project_settings").all()) {
    const [project, said] = [textOf(row["project"]), properties(row["settings"])]
    if (typeof said["path"] !== "string" || !cloned.has(project) || !leadsNowhere(said["path"])) continue
    client.prepare("UPDATE project_settings SET settings = ? WHERE project = ?").run(less(said, ["path"]), project)
    const name = textOf(row["name"]) || project
    if (!dropped.includes(name)) dropped.push(name)
  }
  return dropped
}

const leaves = (raw: Parsed, table: string): ConfigChange[] =>
  Object.entries(section(raw, table)).flatMap(([key, held]) => {
    if (typeof held !== "object" || held === null || Array.isArray(held)) return [{ table, key, value: held as Writable }]
    return Object.entries(held).map(([inner, value]) => ({ table: `${table}.${key}`, key: inner, value: value as Writable }))
  })

const valueIn = (raw: Parsed, table: string, key: string) => (section(raw, table)[key] ?? null) as Writable | null

/** The edits that give the arriving configuration this machine's own keys back. */
export function machineChanges(arriving: Parsed, here: Parsed): ConfigChange[] {
  const differs = ({ key, table, value }: ConfigChange) => !isDeepStrictEqual(valueIn(arriving, table, key), value)
  const keys = MACHINE_KEYS.map(([table, key]) => ({ table, key, value: valueIn(here, table, key) }))
  const tables = MACHINE_TABLES.flatMap((name) => {
    const mine = leaves(here, name)
    const gone = leaves(arriving, name).filter((one) => !mine.some(({ key, table }) => table === one.table && key === one.key))
    return [...gone.map(({ key, table }) => ({ table, key, value: null })), ...mine]
  })
  return [...keys, ...tables].filter(differs)
}

/** The arriving `config.toml`, given this machine's own keys back, in its place. */
function configure({ file, machine, vault }: MigrationDesk, staged: string): void {
  const here = existsSync(file.path) ? readRaw(file.path) : {}
  const folder = privateDir(dirname(file.path))
  const writing = new ConfigFile(vault, machine, join(folder, `.${basename(file.path)}.migrating`))
  writePrivate(writing.path, readFileSync(staged))
  try {
    if (Object.keys(here).length > 0) writing.edit(machineChanges(readRaw(writing.path), here))
    renameSync(writing.path, file.path)
  } finally {
    for (const left of [writing.path, `${writing.path}.bak`, join(folder, `.${basename(writing.path)}.lock`)]) {
      rmSync(left, { force: true })
    }
  }
}

export interface Arrived extends ToLookAt {
  applied: boolean
  ponos: string
  created: string
  counts: Record<string, number>
  timezone: { archive: string; here: string }
  dropped: string[]
  /** Where the vault's key is, or would be, kept. */
  key: string
  /** Where what was here is. */
  kept: string
}

/** Bring an archive in, in place of this Ponos — or, without `apply`, say how it would go. */
export async function unpack(desk: MigrationDesk, source: string, { apply = false, port = 0 } = {}): Promise<Arrived> {
  const { machine, state, vault, version } = desk
  const home = privateDir(state)
  if (apply) {
    const daemon = scheduler(state)
    if (daemon?.pid) {
      throw new MigrationError(
        `the daemon is running here (pid ${daemon.pid}): \`ponos service off\`, or ` +
          "`supervisorctl stop daemon console` in the container, then import again",
      )
    }
    if (port && (await consoleAnswers(port))) {
      throw new MigrationError(
        `a console answers on port ${port} here and holds ponos.db open: stop it ` +
          "(`ponos service off`, or `supervisorctl stop console` in the container), then import again",
      )
    }
  }
  const staging = mkdtempSync(join(home, ".migration-"))
  try {
    const manifest = await unpackedInto(source, staging, version)
    const looked = lookedAt(join(staging, DATABASE), machine)
    const written = existsSync(join(staging, KEY)) ? trim(readFileSync(join(staging, KEY), "utf8")) : ""
    let [raw, key]: [Buffer | null, string] = [null, ""]
    try {
      raw = written ? decodedKey(written) : null
      if (raw) key = vault.keys.adopt(raw, { apply: false })
    } catch (error) {
      if (!(error instanceof VaultError)) throw error
      throw new MigrationError(error.message, { cause: error })
    }
    const kept = apply ? arrive(desk, staging, raw) : ""
    return {
      applied: apply,
      ponos: textOf(manifest["ponos"]),
      created: textOf(manifest["created"]),
      ...looked,
      timezone: { archive: textOf(manifest["timezone"]), here: timezoneName(machine) },
      key,
      kept,
    }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

function lookedAt(database: string, { home }: Installation): ToLookAt & Pick<Arrived, "counts" | "dropped"> {
  let opened: Database
  try {
    opened = openDatabase(database)
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error
    throw new MigrationError(`the archive's ponos.db cannot be opened here: ${error.message}`, { cause: error })
  }
  try {
    const { client } = opened
    const dropped = opened.write(() => dropPaths(client, home))
    return { dropped, ...toLookAt(client), counts: countsOf(client) }
  } finally {
    opened.close()
  }
}

/** Everything in its place, and Ponos paused; where what was here went. */
function arrive(desk: MigrationDesk, staging: string, key: Buffer | null): string {
  const { state, vault } = desk
  const { kept, undo } = swap(desk, staging)
  try {
    if (key) vault.keys.adopt(key)
  } catch (error) {
    if (!(error instanceof VaultError)) throw error
    // The Python stops there, on a vault its key does not open: what was here is put back.
    undo()
    throw new MigrationError(`${error.message}: nothing was changed here`, { cause: error })
  }
  const arriving = join(staging, CONFIG)
  if (existsSync(arriving)) {
    try {
      configure(desk, arriving)
    } catch (error) {
      if (!(error instanceof ConfigError) && !(error instanceof Error && "code" in error)) throw error
      const copy = join(kept, `${CONFIG}.arriving`)
      copyFileSync(arriving, copy)
      throw new MigrationError(
        `everything is in place but config.toml, which was refused: ${error.message} — the arriving one is ${copy}`,
        { cause: error },
      )
    }
  }
  beginPause(state, { mode: "drain", by: "migration" })
  return kept
}

/** Move what is here aside, then the archive's files into their places. */
function swap({ file, state, vault }: MigrationDesk, staging: string): { kept: string; undo: () => void } {
  const kept = privateDir(join(state, `before-migration-${dayAndTime(new Date())}`))
  const moved: [from: string, to: string][] = []
  const move = (from: string, to: string) => {
    if (!existsSync(from)) return
    renameSync(from, to)
    moved.push([from, to])
  }
  const carried = [DATABASE, VAULT, ...FOLDERS, ...FILES]
  const beside = [DATABASE, VAULT].flatMap((name) => [`${name}-wal`, `${name}-shm`])
  for (const name of [...carried, ...beside]) move(join(state, name), join(kept, name))
  if (existsSync(file.path)) copyFileSync(file.path, join(kept, CONFIG))
  if (existsSync(vault.keys.path)) copyFileSync(vault.keys.path, join(kept, KEY))
  for (const name of carried) move(join(staging, name), join(state, name))
  const undo = () => {
    for (const [from, to] of moved.toReversed()) renameSync(to, from)
    rmSync(kept, { recursive: true, force: true })
  }
  return { kept, undo }
}
