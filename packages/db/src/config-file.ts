/**
 * `config.toml` written, and its secrets kept in Ponos's vault — the writing half of
 * `config.py`.
 *
 * A configuration is not a form: half of it applied is a runner that claims tickets it
 * cannot finish. So a set of changes is made on a copy beside the file, the copy is
 * *loaded*, and only then does it take the file's place, whole and with its permissions.
 * A secret is not the file's: it goes to the vault, and whatever line the file still had
 * for it goes.
 *
 * Two saves at once take turns, on a lock beside the file — not on the file itself, which
 * a rename replaces. It is the Python's lock: a save from either waits for the other.
 */

import { chmodSync, existsSync, readFileSync, renameSync, rmSync, statSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { said, trim } from "@ponos/core"
import {
  type Config,
  ConfigError,
  configPath,
  exposed,
  type Installation,
  load,
  readRaw,
  readSecrets,
  scrubbed,
  section,
  type SecretKey,
  SECRETS,
  type Writable,
  writeLine,
} from "@ponos/core/agent"

import { besideIt, errorCode, writePrivate } from "./disk.ts"
import { isDatabaseFailure } from "./errors.ts"
import { locked } from "./lock.ts"
import { digest, isDigest } from "./passwords.ts"
import { refuseInstalled } from "./state.ts"
import { VaultError } from "./vault-key.ts"
import type { Vault } from "./vault.ts"

/** One key of one table, set — or removed with null: the loader then fills it in itself. */
export interface ConfigChange {
  table: string
  key: string
  value: Writable | null
}

const PASSWORD = SECRETS["web.password"]

function isSecret(name: string): name is SecretKey {
  return Object.hasOwn(SECRETS, name)
}

/** Whether the vault is what failed: its key, its file, or the disk under it. */
export function isVaultFailure(error: unknown): error is Error {
  return error instanceof VaultError || isDatabaseFailure(error) || errorCode(error) !== ""
}

/** The console's password as the vault keeps it; a digest already stays one. */
function passwordDigest(value: string): string {
  const password = trim(value)
  return isDigest(password) ? password : digest(password)
}

function textOf(path: string): string {
  return readFileSync(path, "utf8").replace(/\r\n?/g, "\n")
}

export class ConfigFile {
  readonly path: string
  readonly #machine: Installation
  readonly #vault: Vault

  constructor(vault: Vault, machine: Installation, path = configPath(machine)) {
    refuseInstalled(path)
    this.path = path
    this.#machine = machine
    this.#vault = vault
  }

  load(): Config {
    return this.#loaded(this.path, this.keptSecrets())
  }

  #loaded(path: string, secrets: Readonly<Record<string, string>>): Config {
    const remember = (value: string) => this.#vault.masking.remember(value)
    return load({ path, machine: this.#machine, secrets, remember })
  }

  /** Alone with the file, for as long as it is read and replaced. */
  locked<T>(work: () => T): T {
    return locked(join(dirname(this.path), `.${basename(this.path)}.lock`), work)
  }

  /**
   * Ponos's own secrets, `NAME → value`; none when the vault cannot be opened: the
   * environment still answers, and `doctor` says why the vault does not.
   */
  keptSecrets(): Record<string, string> {
    try {
      return this.#vault.own()
    } catch (error) {
      if (!isVaultFailure(error)) throw error
      return {}
    }
  }

  /** Put another text in the file's place, in one step and with the file's permissions. */
  replace(text: string, path = this.path): void {
    const scratch = besideIt(path, "saving")
    try {
      writePrivate(scratch, text)
      chmodSync(scratch, statSync(path).mode & 0o777)
      renameSync(scratch, path)
    } finally {
      rmSync(scratch, { force: true })
    }
  }

  /**
   * Apply a set of changes, all of them or none; the keys that changed, `table.key` each.
   * The file it displaces is kept as `config.toml.bak`, less its secrets.
   */
  edit(changes: readonly ConfigChange[]): string[] {
    return this.locked(() => this.#edit(changes))
  }

  #edit(changes: readonly ConfigChange[]): string[] {
    const original = textOf(this.path)
    const pending = this.keptSecrets()
    const secrets: Record<string, string | null> = {}
    const touched = new Set<string>()
    let text = original
    for (const { table, key, value } of changes) {
      const name = `${table}.${key}`
      const secret = isSecret(name) ? SECRETS[name] : null
      const before = text
      text = writeLine(text, table, key, secret ? null : value)
      if (text !== before) touched.add(name)
      if (!secret) continue
      let typed = trim(String(value ?? ""))
      if (typed && secret === PASSWORD) typed = passwordDigest(typed)
      if (typed === (pending[secret] ?? "")) continue
      touched.add(name)
      secrets[secret] = typed || null
      if (typed) pending[secret] = typed
      else delete pending[secret]
    }
    if (touched.size === 0) return []

    this.#checked(text, pending)
    if (Object.keys(secrets).length > 0) {
      try {
        this.#vault.keepOwn(secrets)
      } catch (error) {
        if (!isVaultFailure(error)) throw error
        throw new ConfigError(`the secret could not be kept in Ponos's vault — ${error.message}`)
      }
    }
    if (text !== original) {
      writePrivate(`${this.path}.bak`, scrubbed(original, exposed(readRaw(this.path))))
      this.replace(text)
    }
    return [...touched]
  }

  /** Refuse a text that would leave a working installation unable to run. */
  #checked(text: string, secrets: Readonly<Record<string, string>>): void {
    const scratch = besideIt(this.path, "checking")
    try {
      writePrivate(scratch, text)
      this.#loaded(scratch, secrets)
    } catch (error) {
      const why = (error instanceof Error ? error.message : String(error)).split("\n", 1)[0] ?? ""
      throw new ConfigError(
        `that would leave the configuration unusable — ${why.replaceAll(scratch, () => this.path)}`,
      )
    } finally {
      rmSync(scratch, { force: true })
    }
  }

  /**
   * Take every secret out of `config.toml`, of its backup and of `secrets.env`, into the
   * vault; what moved. Moved rather than copied: one left in clear is what this is about.
   * A name the vault already holds is kept, being newer than either file, and `secrets.env`
   * wins over `config.toml`. When the vault refuses, both files are left as they were.
   */
  moveSecrets(): string[] {
    return this.locked(() => {
      const raw = readRaw(this.path)
      const found = exposed(raw)
      const legacy = join(dirname(this.path), "secrets.env")
      if (found.length === 0 && !existsSync(legacy)) return []
      const lines = existsSync(legacy) ? readSecrets(textOf(legacy)) : {}
      const held = new Set(this.#vault.ownNames())
      const written = found.map((key) => {
        const dot = key.lastIndexOf(".")
        return [SECRETS[key], trim(said(section(raw, key.slice(0, dot))[key.slice(dot + 1)]))] as const
      })
      const moving = Object.fromEntries(
        [...written, ...Object.entries(lines)].filter(([name, value]) => !held.has(name) && trim(value)),
      )
      const password = moving[PASSWORD]
      if (password) moving[PASSWORD] = passwordDigest(password)
      if (Object.keys(moving).length > 0) this.#vault.keepOwn(moving)

      for (const path of [this.path, `${this.path}.bak`]) {
        const keys = existsSync(path) ? exposed(readRaw(path)) : []
        if (keys.length > 0) this.replace(scrubbed(textOf(path), keys), path)
      }
      rmSync(legacy, { force: true })
      // A line in an inline table is out of reach: it stays, and only what left is said.
      const left = exposed(readRaw(this.path))
      const names = Object.keys(lines).filter((name) => Object.hasOwn(moving, name))
      return [...found.filter((key) => !left.includes(key)), ...names.toSorted()]
    })
  }

  /** Replace a password the vault keeps in clear by its digest; whether it was. */
  hashPassword(): boolean {
    const kept = trim(this.keptSecrets()[PASSWORD] ?? "")
    if (!kept || isDigest(kept)) return false
    this.#vault.keepOwn({ [PASSWORD]: passwordDigest(kept) })
    return true
  }
}
