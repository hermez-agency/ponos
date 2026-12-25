/** The cases of `tests/test_migration.py`, and an archive of each program brought in by the other. */

import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import type { AddressInfo } from "node:net"
import { join, resolve } from "node:path"
import { pipeline } from "node:stream/promises"

import { installation, readRaw } from "@ponos/core/agent"
import { ConfigFile, currentPause, encodedKey, type Keyring, openDatabase, scheduling, Vault, VaultError } from "@ponos/db"
import { expect, onTestFinished, test } from "vitest"

import { fakeKeyring, folder, type Home, home } from "../../../packages/db/test/support.ts"
import { keptWorktrees, machineChanges, type MigrationDesk, MigrationError, outdatedWords, pack, timezoneName, unpack } from "../src/migration.ts"
import { tarred, type TarFile, untarred } from "../src/tar.ts"
import { PYTHON } from "./python.ts"

const [PROJECT, LOCAL, SCHEDULE, TICKET] = ["c", "d", "e", "a"].map((one) => one.repeat(32)) as [string, string, string, string]
const ENTRY = "entry-SECRET-value-42"
const STAMP = "2026-11-01T09:00:00+00:00"
const PICTURE = Buffer.from("\x89PNG picture", "latin1")
/** Past the hundred characters a header holds, and not in ASCII: what a `pax` record is for. */
const LONG = `${"été-".repeat(40)}.txt`
const SERVER =
  '[runner]\nworkspace_root = "/workspace"\nmax_concurrent = 2\n\n[web]\nhost = "0.0.0.0"\n\n[browsers.cardona]\nidentity = "Salvador"\n'

type Ponos = MigrationDesk & { at: Home }

/** From the package as the code imports it: its errors are told by their class. */
const vault = ({ state, config, environment }: Home, keyring: Keyring = fakeKeyring({ usable: false })) =>
  new Vault({ state, config, environment, keyring })

/** A machine of its own: state, configuration, vault key. */
function arrivedOn(configuration = "", keyring?: Keyring): Ponos {
  const at = home()
  const own = vault(at, keyring)
  const machine = installation(at.environment, at.environment["HOME"])
  const file = new ConfigFile(own, machine)
  if (configuration) writeFileSync(file.path, configuration)
  return { at, state: at.state, vault: own, file, machine, version: "0.0.0-test" }
}

/** A laptop's Ponos: projects, a recurrence of before, a ticket, a vault entry, a page's file. */
function laptop(clone: string): Ponos {
  const desk = arrivedOn(
    '[runner]\nworkspace_root = "/home/me/workspace"\nmax_concurrent = 7\n\n[web]\nurl = "https://laptop.ts.net"\n',
  )
  desk.vault.create({ name: "DEPLOY_KEY", kind: "token", values: { value: ENTRY }, projects: [PROJECT] })
  onBoard(desk, ({ client }) => {
    const page = client.prepare(
      "INSERT INTO board_pages (id, collection, title, properties, body, created, edited) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    page.run(PROJECT, "projects", "Site", JSON.stringify({ path: clone, github: "https://github.com/me/site" }), "", STAMP, STAMP)
    page.run(LOCAL, "projects", "Notes", '{"path": "/home/me/notes"}', "", STAMP, STAMP)
    const daily = JSON.stringify({ Active: true, Cadence: "Daily", At: "11:30" })
    page.run(SCHEDULE, "schedules", "LinkedIn", daily, "Open the Hermez Chrome (deviceId 27e5…) with select_browser.", STAMP, STAMP)
    page.run("context", "context", "Context", "{}", "Use Claude in Chrome.", STAMP, STAMP)
    client.prepare("INSERT INTO project_settings (project, name, settings) VALUES (?, 'Site', ?)").run(PROJECT, JSON.stringify({ path: clone }))
    client
      .prepare(
        "INSERT INTO tickets (id, title, project, status, mission, created_at, edited_at) VALUES (?, 'Ready one', ?, 'ready', 'do it', ?, ?)",
      )
      .run(TICKET, PROJECT, STAMP, STAMP)
  })
  mkdirSync(join(desk.state, "page-files"))
  writeFileSync(join(desk.state, "page-files", "block.png"), PICTURE)
  mkdirSync(join(desk.state, "library", "empty"), { recursive: true })
  writeFileSync(join(desk.state, "library", LONG), "à garder")
  return desk
}

function onBoard<T>({ state }: Pick<MigrationDesk, "state">, work: (board: ReturnType<typeof openDatabase>) => T): T {
  const board = openDatabase(join(state, "ponos.db"))
  try {
    return work(board)
  } finally {
    board.close()
  }
}

const value = (desk: Ponos, sql: string, ...args: string[]) =>
  onBoard(desk, ({ client }) => Object.values(client.prepare(sql).get(...args) ?? {}))

async function packed(desk: Ponos, target = join(folder(), "move.tar.gz")): Promise<string> {
  const board = openDatabase(join(desk.state, "ponos.db"))
  try {
    await pack(desk, board, target)
  } finally {
    board.close()
  }
  return target
}

const PROPERTIES = "SELECT properties FROM board_pages WHERE id = ?"
const parsed = ([text]: unknown[]): Record<string, unknown> => JSON.parse(String(text)) as Record<string, unknown>

/** What a laptop moved to a server leaves there, whichever program did it. */
function expectMoved(there: Ponos): void {
  expect(value(there, "SELECT title, status FROM tickets WHERE id = ?", TICKET)).toEqual(["Ready one", "ready"])
  expect(there.vault.value("DEPLOY_KEY")).toBe(ENTRY)
  expect(readFileSync(join(there.state, "page-files", "block.png"))).toEqual(PICTURE)
  expect(readFileSync(join(there.state, "library", LONG), "utf8")).toBe("à garder")
  expect(currentPause(there.state)).toMatchObject({ by: "migration", mode: "drain" })
  // The person's settings arrive, the machine's own stay.
  expect(readRaw(there.file.path)).toEqual({
    runner: { max_concurrent: 7n, workspace_root: "/workspace" },
    web: { host: "0.0.0.0" },
    browsers: { cardona: { identity: "Salvador" } },
  })
  // Cloned again from GitHub; without it, its path is all a project has.
  expect(parsed(value(there, PROPERTIES, PROJECT))).toEqual({ github: "https://github.com/me/site" })
  expect(parsed(value(there, "SELECT settings FROM project_settings WHERE project = ?", PROJECT))).toEqual({})
  expect(parsed(value(there, PROPERTIES, LOCAL))).toEqual({ path: "/home/me/notes" })
  expect(readdirSync(there.state).filter((name) => name.startsWith(".migration"))).toEqual([])
}

test("a machine moved whole arrives with its vault, its files, and paused", async () => {
  const clone = folder()
  mkdirSync(join(clone, ".git"))
  const archive = await packed(laptop(clone))
  // It holds every secret.
  expect(statSync(archive).mode & 0o077).toBe(0)
  // The clone stays behind: the server has none yet.
  rmdirSync(join(clone, ".git"))

  const there = arrivedOn(SERVER)
  const said = await unpack(there, archive, { apply: true })
  expectMoved(there)
  expect(said).toMatchObject({
    applied: true,
    dropped: ["Site"],
    byHand: [{ name: "Notes", path: "/home/me/notes" }],
    recurrences: [{ title: "LinkedIn", at: "11:30", active: true, outdated: ["deviceid", "select_browser"] }],
    mentions: [{ kind: "context", title: "Context", words: ["claude in chrome"] }],
    counts: { tickets: 1 },
  })
  expect(readFileSync(join(said.kept, "config.toml"), "utf8")).toBe(SERVER)
})

test("a dry run says what would arrive, and writes nothing", async () => {
  const archive = await packed(laptop(folder()))
  const there = arrivedOn(SERVER)
  const said = await unpack(there, archive)
  expect(said).toMatchObject({ applied: false, kept: "", counts: { tickets: 1 }, key: there.vault.keys.path })
  expect(readdirSync(there.state)).toEqual([])
  expect(existsSync(there.vault.keys.path)).toBe(false)
  expect(readFileSync(there.file.path, "utf8")).toBe(SERVER)
})

test("no export while a session runs, or while the daemon holds its place", async () => {
  const desk = laptop(folder())
  const board = openDatabase(join(desk.state, "ponos.db"))
  onTestFinished(() => board.close())
  const target = join(folder(), "move.tar.gz")
  await expect(pack(desk, board, target, ["PON-1  Busy"])).rejects.toThrow("a session is running: PON-1  Busy")
  const held = scheduling(desk.state)
  await expect(pack(desk, board, target)).rejects.toThrow(`the daemon is running (pid ${process.pid})`)
  await expect(unpack(desk, target, { apply: true })).rejects.toThrow(`the daemon is running here (pid ${process.pid})`)
  held.release()
  expect(existsSync(target)).toBe(false)
})

test("no import while a console holds the database open", async () => {
  const listening = createServer().listen(0, "127.0.0.1")
  await new Promise((ready) => listening.once("listening", ready))
  onTestFinished(() => void listening.close())
  const { port } = listening.address() as AddressInfo
  await expect(unpack(arrivedOn(), "nowhere", { apply: true, port })).rejects.toThrow(`a console answers on port ${port} here`)
})

const manifest = (said: object) => ({ name: "manifest.json", content: Buffer.from(JSON.stringify(said)) })

const written = async (...files: Partial<TarFile>[]) => {
  const path = join(folder(), "evil.tar.gz")
  const whole = files.map((file) => ({ name: "", mode: 0o600, modified: 0, content: Buffer.from("x"), ...file }))
  await pipeline(tarred(whole), createWriteStream(path))
  return path
}

test("what no migration writes is refused, and nothing leaves the staging folder", async () => {
  const desk = arrivedOn()
  for (const name of ["../escaped", "library/../../escaped", "/etc/escaped", "other.db"]) {
    await expect(unpack(desk, await written({ name })), name).rejects.toThrow(`the archive holds ${name}, which no migration writes`)
  }
  await expect(unpack(desk, await written({ name: "ponos.db" }))).rejects.toThrow("has no manifest")
  await expect(unpack(desk, await written(manifest({ kind: "other" })))).rejects.toThrow("is not an archive of `ponos migrate export`")
  const newer = manifest({ kind: "ponos-migration", format: 2, ponos: "9.0.0" })
  await expect(unpack(desk, await written(newer))).rejects.toThrow("written by Ponos 9.0.0, in a format this Ponos (0.0.0-test) does not read")
  const none = join(folder(), "none.tar.gz")
  await expect(unpack(desk, none)).rejects.toThrow(MigrationError)
  writeFileSync(none, "not a tar")
  await expect(unpack(desk, none)).rejects.toThrow("cannot be read as a migration archive")
  expect(readdirSync(desk.state)).toEqual([])
})

test("an archive cut short is refused rather than read as far as it goes", async () => {
  const whole = readFileSync(await packed(laptop(folder())))
  const cut = join(folder(), "cut.tar.gz")
  writeFileSync(cut, whole.subarray(0, whole.length / 2))
  await expect(unpack(arrivedOn(), cut)).rejects.toThrow("cannot be read as a migration archive")
})

test("a vault key set in the environment that differs is refused", () => {
  const at = home()
  const raw = randomBytes(32)
  const own = vault(at).keys
  const contradicted = vault({ ...at, environment: { ...at.environment, PONOS_VAULT_KEY: encodedKey(randomBytes(32)) } })
  expect(() => contradicted.keys.adopt(raw, { apply: false })).toThrow(VaultError)
  expect(own.adopt(raw)).toBe(own.path)
  expect(own.found()?.raw).toEqual(raw)
})

test("a keyring that refuses the arriving key leaves everything as it was", async () => {
  const archive = await packed(laptop(folder()))
  const keyring = fakeKeyring()
  const there = arrivedOn(SERVER, keyring)
  there.vault.create({ name: "OWN_KEY", kind: "token", values: { value: "kept-SECRET-1" }, projects: [] })
  onBoard(there, ({ client }) => client.exec("UPDATE board_pages SET title = 'Mine'"))
  await expect(unpack({ ...there, vault: vault(there.at, { ...keyring, write: () => false }) }, archive, { apply: true })).rejects.toThrow(
    "the system keyring refused the vault's key: nothing was changed here",
  )
  expect(there.vault.value("OWN_KEY")).toBe("kept-SECRET-1")
  expect(value(there, "SELECT title FROM board_pages")).toEqual(["Mine"])
  expect(readdirSync(there.state).filter((name) => name.startsWith("before-"))).toEqual([])
  expect(currentPause(there.state)).toBeNull()
})

test("the machine's keys keep the values of the machine arrived on", () => {
  const arriving = {
    runner: { workspace_root: "~/workspace", max_concurrent: 15n },
    web: { url: "https://laptop", email: "me@example.com" },
    machine: { unblock_minutes: 5n },
  }
  const here = { runner: { workspace_root: "/workspace" }, browsers: { hermez: { identity: "Rémy" } } }
  expect(machineChanges(arriving, here)).toEqual([
    { table: "runner", key: "workspace_root", value: "/workspace" },
    { table: "web", key: "url", value: null },
    { table: "machine", key: "unblock_minutes", value: null },
    { table: "browsers.hermez", key: "identity", value: "Rémy" },
  ])
})

test("the browsers' old names are found whatever their spelling", () => {
  expect(outdatedWords("Claude-in-Chrome, device_id, mcp__claude-in-chrome__navigate, google-chrome-stable")).toEqual([
    "claude-in-chrome",
    "device_id",
    "google-chrome-stable",
    "mcp__claude-in-chrome",
  ])
  expect(outdatedWords("browser-cardona, Chromium")).toEqual([])
})

test("the timezone is the one TZ names, and none for a name nobody knows", () => {
  expect(timezoneName({ environment: { TZ: ":Australia/Sydney" } })).toBe("Australia/Sydney")
  expect(timezoneName({ environment: { TZ: "Mars/Olympus" } })).toBe("")
})

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@t", ...args], { cwd, stdio: "ignore" })

test("a worktree with work only this machine has is told from a clean one", async () => {
  const { state } = arrivedOn()
  expect(await keptWorktrees(state)).toEqual([])
  const [origin, root] = [join(folder(), "origin.git"), join(state, "worktrees")]
  mkdirSync(join(root, "broken"), { recursive: true })
  git(root, "init", "--bare", "-b", "main", origin)
  for (const name of ["clean", "uncommitted", "unpushed"]) {
    git(root, "clone", origin, name)
    const at = join(root, name)
    git(at, "checkout", "-B", "main")
    if (name === "clean") git(at, "commit", "--allow-empty", "-m", "one")
    if (name === "clean") git(at, "push", "origin", "main")
    if (name === "unpushed") git(at, "commit", "--allow-empty", "-m", "two")
    if (name === "uncommitted") writeFileSync(join(at, "file"), "x")
  }
  expect(await keptWorktrees(state)).toEqual([
    { name: "broken", branch: "", state: "unreadable" },
    { name: "clean", branch: "main", state: "clean" },
    { name: "uncommitted", branch: "main", state: "uncommitted" },
    { name: "unpushed", branch: "main", state: "unpushed" },
  ])
})

// -- the two programs ----------------------------------------------------------------

const everyRow = (one: Ponos) =>
  onBoard(one, ({ client }) =>
    ["board_pages", "tickets", "project_settings", "migrations"].map((table) => client.prepare(`SELECT * FROM ${table}`).all()),
  )

const names = async (path: string) => {
  const found: string[] = []
  for await (const { kind, name } of untarred(createReadStream(path))) found.push(`${kind} ${name}`)
  return found.toSorted()
}

const installed = ({ at }: Ponos, ...line: string[]) =>
  execFileSync(PYTHON, ["-m", "ponos", "migrate", ...line], {
    env: { ...at.environment, PYTHONPATH: resolve(import.meta.dirname, "../../../src") },
    encoding: "utf8",
  })

test("each program brings in the other's archive, whole", { timeout: 60_000 }, async () => {
  const desk = laptop(folder())
  const [here, theirs] = [await packed(desk), join(folder(), "python.tar.gz")]
  installed(desk, "export", "-o", theirs)

  expect(await names(here)).toEqual(await names(theirs))

  // A port of its own: a console may well answer on the usual one here.
  const free = SERVER.replace("[web]\n", "[web]\nport = 9\n")
  const [server, other] = [arrivedOn(SERVER), arrivedOn(free)]
  const said = await unpack(server, theirs, { apply: true })
  expect(said.dropped).toEqual(["Site"])
  expectMoved(server)
  expect(installed(other, "import", here, "--yes")).toContain("cloned again from GitHub at their first ticket: Site")
  writeFileSync(other.file.path, readFileSync(other.file.path, "utf8").replace("port = 9\n", ""))
  expectMoved(other)
  expect(everyRow(other)).toEqual(everyRow(server))
})
