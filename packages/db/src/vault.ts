/**
 * Ponos's own vault, `vault.db`: each entry sealed on its own — `vault_store.py`.
 *
 * AES-256-GCM, with a nonce of 96 random bits per write, and **the entry's identity as
 * associated data**: its id, name, kind, projects and address. A sealed value copied onto
 * another row, a project added by hand, an address changed there no longer opens, so nobody
 * with write access to the file alone can hand a key to a project.
 *
 * Ponos's own secrets are sealed here too, in a table of their own (`own`): not entries, so
 * that no project can be granted one. An entry may carry an address: no secret, but sealed
 * with the value all the same, since for a login it is the only site it is ever typed into.
 *
 * The journal says who did what to an entry, and every time a session was given it; never a
 * value.
 *
 * The file is opened for each call and closed after it, in the rollback mode the Python
 * keeps it in: its journal is deleted, never left beside it, and `secure_delete` zeroes what
 * a revoked entry was on.
 */

import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto"
import { closeSync, constants, existsSync, openSync, statSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { trim } from "@ponos/core"
import { asc, desc, eq, inArray, max, ne, or } from "drizzle-orm"

import { VAULT_STATEMENTS } from "./baseline.ts"
import { stamp } from "./clock.ts"
import { Database, type Orm } from "./database.ts"
import { PRIVATE, privateDir } from "./disk.ts"
import { list } from "./json.ts"
import { Masking } from "./masking.ts"
import { vaultEntries, vaultJournal, vaultMeta, vaultOwn } from "./schema.ts"
import { refuseInstalled } from "./state.ts"
import {
  addressVariable,
  byCodePoint,
  checkedDescription,
  checkedExpiry,
  checkedName,
  checkedProjects,
  checkedUrl,
  checkedValues,
  ENTRY_KINDS,
  type EntryValues,
  grants,
  isEntryKind,
  isReserved,
  printOf,
  Refused,
  variablesOf,
} from "./vault-entry.ts"
import { type Environment, type Key, KEY_BYTES, type Keyring, KeyStore, VaultError } from "./vault-key.ts"

const NONCE_BYTES = 12
const TAG_BYTES = 16

/** How long a second writer waits, as the Python's does. */
const VAULT_TIMEOUT_MS = 10_000

/** How close an expiry is before `ponos doctor` says so. */
export const EXPIRING_DAYS = 14

/**
 * A value nobody reads, that tells a wrong key from a right one. What it is bound to says
 * how the entries are sealed: `check:2` since an address is part of it, `check` before.
 */
const CHECK = "ponos-vault-check"
const CHECKED = "check:2"
const CHECKED_BEFORE = "check"

type EntryRow = typeof vaultEntries.$inferSelect
type JournalRow = typeof vaultJournal.$inferSelect

/** The entry asked for is not in the vault. */
export class NoSuchEntry extends Error {
  constructor() {
    super("no such entry in the vault")
  }
}

/** How a sign-in by Ponos's browser ended, as the journal writes it. */
export const SIGN_INS = ["login", "login-failed", "login-second-factor", "login-refused"] as const
export type SignIn = (typeof SIGN_INS)[number]

export interface NewEntry {
  name: string
  kind: string
  values: EntryValues
  projects: readonly string[]
  description?: string
  expires?: string
  url?: string
}

export type EntryChange = Partial<Pick<NewEntry, "values" | "projects" | "description" | "expires" | "url">>

interface Sealed {
  nonce: Buffer
  sealed: Buffer
}

function seal(raw: Buffer, plain: string, to: string): Sealed {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv("aes-256-gcm", raw, nonce, { authTagLength: TAG_BYTES }).setAAD(Buffer.from(to))
  const text = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return { nonce, sealed: Buffer.concat([text, cipher.getAuthTag()]) }
}

function open(raw: Buffer, { nonce, sealed }: Sealed, to: string): string {
  try {
    const decipher = createDecipheriv("aes-256-gcm", raw, nonce, { authTagLength: TAG_BYTES })
    decipher.setAAD(Buffer.from(to)).setAuthTag(sealed.subarray(-TAG_BYTES))
    return Buffer.concat([decipher.update(sealed.subarray(0, -TAG_BYTES)), decipher.final()]).toString("utf8")
  } catch (error) {
    throw new VaultError("an entry of the vault was changed, or moved: refused", { cause: error })
  }
}

type Identity = Pick<EntryRow, "id" | "name" | "kind" | "projects" | "url">

function projectsOf(row: Pick<EntryRow, "projects">): string[] {
  return list(row.projects).map(String)
}

/** What a sealed value is bound to: the entry it was written for, who may read it, and where. */
function bound(row: Identity): string {
  const projects = projectsOf(row).toSorted(byCodePoint).join(",")
  return ["ponos-vault:2", row.id, row.name, row.kind, projects, row.url].join("\n")
}

/** The same, as a vault sealed it before an entry's address was part of it. */
function boundBefore(row: Identity): string {
  return ["ponos-vault:1", row.id, row.name, row.kind, projectsOf(row).toSorted(byCodePoint).join(",")].join("\n")
}

function ownBound(name: string): string {
  return `ponos-own:1\n${name}`
}

function held(raw: Buffer, row: EntryRow): Record<string, string> {
  return JSON.parse(open(raw, row, bound(row))) as Record<string, string>
}

export interface VaultOptions {
  /** The state directory, where `vault.db` is. */
  state: string
  /** The configuration directory, where `vault.key` is. */
  config: string
  environment: Environment
  keyring: Keyring
}

export class Vault {
  readonly path: string
  readonly keys: KeyStore
  /** Masks what this vault holds, and what this process has read elsewhere. */
  readonly masking: Masking
  readonly #state: string
  #own: { stamp: string; values: Record<string, string> } | null = null

  constructor({ state, config, environment, keyring }: VaultOptions) {
    this.path = join(state, "vault.db")
    // The key too: drawn or turned there, it would lock the installed Ponos out of its vault.
    for (const one of [this.path, config]) refuseInstalled(one)
    this.#state = state
    this.keys = new KeyStore(config, environment, keyring)
    this.masking = new Masking({ stamp: () => this.stamp(), values: () => this.values() })
  }

  get exists(): boolean {
    return existsSync(this.path)
  }

  /** Which `vault.db` is there, and as it was last written; null for none. */
  stamp(): string | null {
    const found = statSync(this.path, { throwIfNoEntry: false, bigint: true })
    return found ? `${found.ino}:${found.mtimeNs}:${found.size}` : null
  }

  // -- the file ------------------------------------------------------------

  #connected<T>(work: (file: Database) => T): T {
    if (!this.exists) {
      privateDir(this.#state)
      // Private before SQLite writes a byte into it.
      closeSync(openSync(this.path, constants.O_CREAT | constants.O_WRONLY, PRIVATE))
    }
    const client = new DatabaseSync(this.path, { timeout: VAULT_TIMEOUT_MS })
    try {
      client.exec("PRAGMA journal_mode = DELETE; PRAGMA secure_delete = ON")
      for (const statement of VAULT_STATEMENTS) {
        client.exec(statement.replace(/^CREATE (TABLE|INDEX) /, "CREATE $1 IF NOT EXISTS "))
      }
      const columns = (table: string) => client.prepare(`PRAGMA table_info(${table})`).all().map((row) => row["name"])
      // A vault written before an entry had an address, or a journal before it said what it became.
      if (!columns("entries").includes("url")) {
        client.exec("ALTER TABLE entries ADD COLUMN url TEXT NOT NULL DEFAULT ''")
      }
      if (!columns("journal").includes("detail")) {
        client.exec("ALTER TABLE journal ADD COLUMN detail TEXT NOT NULL DEFAULT ''")
      }
      return work(new Database(this.path, client))
    } finally {
      client.close()
    }
  }

  /** Read a vault that is there; `otherwise` for one never used, which is not created. */
  #read<T>(otherwise: T, work: (orm: Orm) => T): T {
    return this.exists ? this.#connected((file) => file.read(work)) : otherwise
  }

  #write<T>(work: (orm: Orm) => T): T {
    return this.#connected((file) => file.write(work))
  }

  /** The key that opens this vault, drawn for one that never had any. */
  #key(orm: Orm, create = false): Key {
    const check = orm.select().from(vaultMeta).where(eq(vaultMeta.key, "check")).get()
    const found = this.keys.found()
    if (!check) {
      if (!found && !create) throw new VaultError("the vault has no key yet")
      const key = found ?? this.keys.draw()
      orm
        .insert(vaultMeta)
        .values({ key: "check", ...seal(key.raw, CHECK, CHECKED) })
        .run()
      return key
    }
    if (!found) {
      throw new VaultError(
        `the vault's key is missing: neither the keyring, PONOS_VAULT_KEY nor ${this.keys.path} holds it`,
      )
    }
    for (const raw of [found.raw, this.keys.pending(found.source)]) {
      const way = raw && [CHECKED, CHECKED_BEFORE].find((how) => opens(raw, check, how))
      if (!raw || !way) continue
      // A rotation that rewrote the vault and stopped before it kept its key.
      if (raw !== found.raw) this.keys.promote(found.source, raw)
      if (way === CHECKED_BEFORE) bindAddresses(orm, raw)
      return { ...found, raw }
    }
    throw new VaultError(`the key in ${found.where} does not open this vault`)
  }

  #row(orm: Orm, reference: string): EntryRow {
    const which = or(eq(vaultEntries.id, reference), eq(vaultEntries.name, reference))
    const row = orm.select().from(vaultEntries).where(which).get()
    if (!row) throw new NoSuchEntry()
    return row
  }

  #writeDown(orm: Orm, row: Pick<EntryRow, "id" | "name">, action: string, said: Partial<JournalRow> = {}): void {
    orm
      .insert(vaultJournal)
      .values({ ...said, entry: row.id, name: row.name, action, at: stamp() })
      .run()
  }

  // -- the entries ---------------------------------------------------------

  /** Every entry, by name, without its value. */
  entries(): VaultEntry[] {
    return this.#read([], (orm) => {
      const last = lastReads(orm)
      const rows = orm.select().from(vaultEntries).orderBy(asc(vaultEntries.name)).all()
      return rows.map((row) => shown(row, last))
    })
  }

  /** What happened to one entry, newest first. */
  history(id: string) {
    const { action, by, ticket, project, detail, at } = vaultJournal
    return this.#read(null, (orm) => {
      if (!orm.select().from(vaultEntries).where(eq(vaultEntries.id, id)).get()) return null
      return orm
        .select({ action, by, ticket, project, detail, at })
        .from(vaultJournal)
        .where(eq(vaultJournal.entry, id))
        .orderBy(desc(vaultJournal.id))
        .limit(200)
        .all()
    }) ?? missing()
  }

  /**
   * The latest additions, replacements and revocations, newest first. Never the `detail`,
   * which may hold an address.
   */
  events(limit = 100) {
    const { id, name, action, by, at } = vaultJournal
    return this.#read([], (orm) =>
      orm
        .select({ id, name, action, by, at })
        .from(vaultJournal)
        .where(inArray(action, ["created", "replaced", "revoked"]))
        .orderBy(desc(id))
        .limit(limit)
        .all(),
    )
  }

  /** A new entry, sealed, and said without its value. */
  create(given: NewEntry, by = ""): VaultEntry {
    const { kind } = given
    if (!isEntryKind(kind)) throw new Refused("kind", `An entry is one of ${ENTRY_KINDS.join(", ")}.`)
    return this.#write((orm) => {
      const name = checkedName(given.name, kind, orm.select().from(vaultEntries).all())
      const values = checkedValues(name, kind, given.values)
      const now = stamp()
      const row = {
        id: randomUUID().replaceAll("-", "").slice(0, 16),
        name,
        kind,
        projects: JSON.stringify(checkedProjects(given.projects)),
        description: checkedDescription(given.description ?? ""),
        expires: checkedExpiry(given.expires ?? ""),
        url: checkedUrl(given.url ?? ""),
        created: now,
        updated: now,
        print: printOf(name, kind, values),
      }
      const key = this.#key(orm, true)
      const made = { ...row, ...seal(key.raw, JSON.stringify(values), bound(row)) }
      orm.insert(vaultEntries).values(made).run()
      this.#writeDown(orm, row, "created", { by })
      return shown(made, new Map())
    })
  }

  /**
   * An entry's value replaced, its projects changed, or what it says of itself. Sealed again
   * every time: who may read it is part of what it is sealed with.
   */
  change(reference: string, given: EntryChange, by = ""): VaultEntry {
    if (!this.exists) throw new NoSuchEntry()
    return this.#write((orm) => {
      const asked = this.#row(orm, reference)
      const { raw } = this.#key(orm)
      // Read again after `#key`, which may have sealed every entry anew.
      const row = this.#row(orm, asked.id)
      const kind = isEntryKind(row.kind) ? row.kind : "token"
      const projects = given.projects ? JSON.stringify(checkedProjects(given.projects)) : row.projects
      const regranted = checkedProjects(projectsOf({ projects })).join("\n") !== projectsOf(row).join("\n")
      const values = given.values && checkedValues(row.name, kind, given.values)
      const next = {
        ...row,
        projects,
        description: given.description === undefined ? row.description : checkedDescription(given.description),
        expires: given.expires === undefined ? row.expires : checkedExpiry(given.expires),
        url: given.url === undefined ? row.url : checkedUrl(given.url),
        print: values ? printOf(row.name, kind, values) : row.print,
        updated: stamp(),
      }
      const plain = values ? JSON.stringify(values) : open(raw, row, bound(row))
      const written = { ...next, ...seal(raw, plain, bound(next)) }
      orm.update(vaultEntries).set(written).where(eq(vaultEntries.id, row.id)).run()
      const readdressed = next.url !== row.url
      if (values) this.#writeDown(orm, row, "replaced", { by })
      if (regranted) this.#writeDown(orm, row, "projects", { by, project: projectsOf(next).join(", ") })
      if (readdressed) this.#writeDown(orm, row, "url", { by, detail: next.url })
      const redescribed = next.description !== row.description || next.expires !== row.expires
      if (redescribed || !(values || regranted || readdressed)) this.#writeDown(orm, row, "described", { by })
      return shown(written, lastReads(orm))
    })
  }

  /** An entry gone for good: its sealed value overwritten, its journal kept. */
  revoke(reference: string, by = ""): VaultEntry {
    if (!this.exists) throw new NoSuchEntry()
    return this.#write((orm) => {
      const row = this.#row(orm, reference)
      const last = shown(row, lastReads(orm))
      orm.delete(vaultEntries).where(eq(vaultEntries.id, row.id)).run()
      this.#writeDown(orm, row, "revoked", { by })
      return last
    })
  }

  /** Why the vault cannot be opened now, or "" when it can — or holds nothing yet. */
  problem(): string {
    try {
      this.#read(undefined, (orm) => {
        if (orm.select().from(vaultMeta).get()) this.#key(orm)
      })
      return ""
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
  }

  // -- what a session is given ---------------------------------------------

  /** The variables a project's sessions are given, as `[vault]` names them. */
  granted(project: string): Record<string, string> {
    const rows = this.#read([], (orm) => orm.select().from(vaultEntries).all())
    const given = rows
      .filter((row) => grants(projectsOf(row), project))
      .flatMap((row) => variablesOf(row.name, row.kind))
      // The runner's own, even to every project: one may have become it since.
      .filter((variable) => !isReserved(variable))
    return Object.fromEntries(given.map((variable) => [variable, `ponos:${variable}`]))
  }

  /** The value of one variable an entry gives, "" when none does. */
  value(variable: string): string {
    return this.#read("", (orm) => {
      const rows = orm.select().from(vaultEntries).all()
      const row = rows.find((one) => one.name === variable || variablesOf(one.name, one.kind).includes(variable))
      if (!row) return ""
      const { raw } = this.#key(orm)
      const values = held(raw, this.#row(orm, row.id))
      // A login named by its entry rather than by one of its two variables.
      return values[variable] ?? values[`${variable}_PASSWORD`] ?? ""
    })
  }

  /**
   * Every secret value the entries hold, whichever project they are granted to, to be
   * masked. A login's user is none, and an entry that does not open is skipped.
   */
  values(): string[] {
    return this.#read([], (orm) =>
      this.#opened(orm, orm.select().from(vaultEntries).all()).flatMap(({ row, values }) =>
        Object.entries(values)
          .filter(([variable]) => row.kind !== "login" || !variable.endsWith("_USER"))
          .map(([, value]) => value),
      ),
    )
  }

  /** Those of `rows` that open, with what they hold. */
  #opened(orm: Orm, rows: readonly EntryRow[]): { row: EntryRow; values: Record<string, string> }[] {
    if (rows.length === 0) return []
    const { raw } = this.#key(orm)
    return rows.flatMap(({ id }) => {
      const row = this.#row(orm, id)
      try {
        return [{ row, values: held(raw, row) }]
      } catch (error) {
        if (error instanceof VaultError) return []
        throw error
      }
    })
  }

  /**
   * The addresses of the entries granted to `project`, as `<NAME>_URL`: given beside the
   * values, and only of the entries that open.
   */
  addresses(project: string): Record<string, string> {
    return this.#read({}, (orm) => {
      const rows = orm.select().from(vaultEntries).where(ne(vaultEntries.url, "")).all()
      const mine = rows.filter(
        (row) => grants(projectsOf(row), project) && !isReserved(addressVariable(row.name)),
      )
      return Object.fromEntries(this.#opened(orm, mine).map(({ row }) => [addressVariable(row.name), row.url]))
    })
  }

  /** Write down that a session was given these variables, once per entry. */
  used(given: readonly string[], ticket: string, project: string): void {
    if (given.length === 0 || !this.exists) return
    this.#write((orm) => {
      for (const row of orm.select().from(vaultEntries).all()) {
        if (!variablesOf(row.name, row.kind).some((variable) => given.includes(variable))) continue
        this.#writeDown(orm, row, "read", { ticket, project })
      }
    })
  }

  /** The logins granted to `project`, by name, with the address of their site. Read without the key. */
  logins(project: string): Record<string, string> {
    const rows = this.#read([], (orm) => orm.select().from(vaultEntries).where(eq(vaultEntries.kind, "login")).all())
    const mine = rows.filter((row) => grants(projectsOf(row), project))
    return Object.fromEntries(mine.map((row) => [row.name, row.url]))
  }

  /** Write down that Ponos's browser signed in with `name`, and how it ended. */
  signedIn(name: string, ticket: string, project: string, result: SignIn): void {
    if (!this.exists) return
    this.#write((orm) => {
      const row = orm.select().from(vaultEntries).where(eq(vaultEntries.name, name)).get()
      if (row) this.#writeDown(orm, row, result, { ticket, project })
    })
  }

  // -- Ponos's own secrets -------------------------------------------------

  /**
   * Ponos's own secrets, `NAME → value`. Throws when there are some and the key does not
   * open them. Kept until the file changes: the configuration asks at every reading.
   */
  own(): Record<string, string> {
    const before = this.stamp()
    if (!before) return {}
    if (this.#own?.stamp !== before) {
      const values = this.#read({}, (orm) => {
        const rows = orm.select().from(vaultOwn).orderBy(asc(vaultOwn.name)).all()
        if (rows.length === 0) return {}
        const { raw } = this.#key(orm)
        return Object.fromEntries(rows.map((row) => [row.name, open(raw, row, ownBound(row.name))]))
      })
      // Stamped after: opening the file may have written to it.
      this.#own = { stamp: this.stamp() ?? before, values }
    }
    return { ...this.#own.values }
  }

  /**
   * Set — or, with "" or null, remove — some of Ponos's own secrets, in one transaction;
   * the names whose value actually changed.
   */
  keepOwn(given: Readonly<Record<string, string | null>>): string[] {
    const wanted = Object.entries(given).map(([name, value]) => [name, trim(value ?? "")] as const)
    if (!wanted.some(([, value]) => value) && !this.exists) return []
    const changed = this.#write((orm) => {
      const rows = new Map(orm.select().from(vaultOwn).all().map((row) => [row.name, row]))
      const needed = wanted.some(([name, value]) => value || rows.has(name))
      const raw = needed ? this.#key(orm, true).raw : null
      return wanted.flatMap(([name, value]) => {
        const row = rows.get(name)
        if (!value) {
          return orm.delete(vaultOwn).where(eq(vaultOwn.name, name)).run().changes ? [name] : []
        }
        if (!raw || (row && opens(raw, row, ownBound(name)) && open(raw, row, ownBound(name)) === value)) return []
        const set = { updated: stamp(), ...seal(raw, value, ownBound(name)) }
        orm
          .insert(vaultOwn)
          .values({ name, ...set })
          .onConflictDoUpdate({ target: vaultOwn.name, set })
          .run()
        return [name]
      })
    })
    this.#own = null
    for (const [, value] of wanted) this.masking.remember(value)
    return changed
  }

  /** The names of Ponos's own secrets, read without the key. */
  ownNames(): string[] {
    const { name } = vaultOwn
    return this.#read([], (orm) => orm.select({ name }).from(vaultOwn).orderBy(asc(name)).all()).map((row) => row.name)
  }

  /**
   * Everything sealed again under a new key; how many entries, and the key. The new one is
   * kept aside first, the vault rewritten in one transaction, and only then the new key put
   * in the old one's place: a rotation cut short anywhere leaves a key that opens the vault.
   * One given by `PONOS_VAULT_KEY` is handed back, for whoever set it to set again.
   */
  rotate(): { entries: number; key: Key } {
    const raw = randomBytes(KEY_BYTES)
    const { entries, was } = this.#write((orm) => {
      const old = this.#key(orm, true)
      this.keys.prepare(old.source, raw)
      const rows = orm.select().from(vaultEntries).all()
      for (const row of rows) {
        const again = seal(raw, open(old.raw, row, bound(row)), bound(row))
        orm.update(vaultEntries).set(again).where(eq(vaultEntries.id, row.id)).run()
        this.#writeDown(orm, row, "rotated")
      }
      for (const row of orm.select().from(vaultOwn).all()) {
        const again = seal(raw, open(old.raw, row, ownBound(row.name)), ownBound(row.name))
        orm.update(vaultOwn).set(again).where(eq(vaultOwn.name, row.name)).run()
      }
      orm.update(vaultMeta).set(seal(raw, CHECK, CHECKED)).where(eq(vaultMeta.key, "check")).run()
      return { entries: rows.length, was: old }
    })
    this.keys.promote(was.source, raw)
    this.#own = null
    return { entries, key: { ...was, raw } }
  }

  /** The entries past their date, and those close to it. */
  expiring(today = new Date()): { past: string[]; soon: string[] } {
    const day = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
    const dated = this.entries().filter((entry) => entry.expires)
    const left = (entry: VaultEntry) => (Date.parse(entry.expires) - day) / 86_400_000
    return {
      past: dated.filter((entry) => left(entry) < 0).map((entry) => entry.name),
      soon: dated.filter((entry) => left(entry) >= 0 && left(entry) < EXPIRING_DAYS).map((entry) => entry.name),
    }
  }
}

function missing(): never {
  throw new NoSuchEntry()
}

function opens(raw: Buffer, row: Sealed, how: string): boolean {
  try {
    open(raw, row, how)
    return true
  } catch {
    return false
  }
}

/**
 * Every entry sealed again with its address, once, the first time a vault from before is
 * opened. The check goes last, in the same transaction: from then on the old way opens
 * nothing. An entry that does not open the old way stays as it is, refused as before.
 */
function bindAddresses(orm: Orm, raw: Buffer): void {
  for (const row of orm.select().from(vaultEntries).all()) {
    if (!opens(raw, row, boundBefore(row))) continue
    const again = seal(raw, open(raw, row, boundBefore(row)), bound(row))
    orm.update(vaultEntries).set(again).where(eq(vaultEntries.id, row.id)).run()
  }
  orm.update(vaultMeta).set(seal(raw, CHECK, CHECKED)).where(eq(vaultMeta.key, "check")).run()
}

type LastRead = Pick<JournalRow, "at" | "ticket" | "project">

function lastReads(orm: Orm): Map<string, LastRead> {
  const last = orm
    .select({ id: max(vaultJournal.id) })
    .from(vaultJournal)
    .where(eq(vaultJournal.action, "read"))
    .groupBy(vaultJournal.entry)
  const rows = orm.select().from(vaultJournal).where(inArray(vaultJournal.id, last)).all()
  return new Map(rows.map((row) => [row.entry, row]))
}

/** An entry as the page and the CLI list it: everything but its value. */
function shown(entry: EntryRow, last: ReadonlyMap<string, LastRead>) {
  const { nonce: _, sealed: __, ...row } = entry
  const used = last.get(row.id)
  return {
    ...row,
    variables: variablesOf(row.name, row.kind),
    projects: projectsOf(row),
    url_variable: row.url ? addressVariable(row.name) : "",
    last_used: used?.at ?? "",
    last_ticket: used?.ticket ?? "",
    last_project: used?.project ?? "",
  }
}

export type VaultEntry = ReturnType<typeof shown>
