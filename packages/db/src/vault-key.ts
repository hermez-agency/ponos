/**
 * Where the vault's master key is kept, and how it is read — `vault_store.py`.
 *
 * 32 random bytes, never derived from a passphrase and never stored beside the data. In
 * order of preference: the system keyring, `PONOS_VAULT_KEY`, or `vault.key` in the
 * configuration directory, apart from `vault.db`.
 *
 * **The system's keyring is one per account, whatever `XDG_STATE_HOME` says.** A checkout
 * running on a board of its own still sees the key of the installed Ponos: written over,
 * that key would close the real vault for good. So `installedKeyring` writes it for the
 * installed version alone, on the state that is its own — a version being tried on a copy
 * of the state reads the key, and leaves it.
 */

import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { accessSync, constants, readFileSync, rmSync } from "node:fs"
import { delimiter, join } from "node:path"

import { trim } from "@ponos/core"
import { isInstalled, VAULT_KEY_VARIABLE } from "@ponos/core/agent"

import { errorCode, privateDir, writeAtomic } from "./disk.ts"

export type Environment = Readonly<Record<string, string | undefined>>

export const KEY_BYTES = 32

/** How long a command is given to answer: an unlock dialog nobody is in front of never does. */
export const TIMEOUT = 20_000

/** The vault, or a provider of keys, that cannot be asked. */
export class VaultError extends Error {}

export type KeySource = "keyring" | "env" | "file"

export interface Key {
  raw: Buffer
  source: KeySource
  /** As a person would look for it. */
  where: string
}

/** The key, and the one a rotation writes first so that one cut short still opens the vault. */
export type KeySlot = "master" | "pending"

export interface Keyring {
  usable: () => boolean
  read: (slot: KeySlot) => string | null
  write: (slot: KeySlot, text: string) => boolean
  clear: (slot: KeySlot) => void
}

/** Whether a command is on the `PATH` of that environment — `shutil.which`. */
export function onPath(command: string, environment: Environment): boolean {
  return (environment["PATH"] ?? "").split(delimiter).some((folder) => {
    try {
      accessSync(join(folder, command), constants.X_OK)
      return folder !== ""
    } catch {
      return false
    }
  })
}

/** Any Secret Service, through `secret-tool`. */
export function secretTool(environment: Environment): Keyring {
  const attributes = ["service", "ponos-vault", "key"]
  const ask = (args: string[], input = ""): string | null => {
    const done = spawnSync("secret-tool", args, { env: { ...environment }, input, encoding: "utf8", timeout: TIMEOUT })
    return done.status === 0 ? done.stdout : null
  }
  return {
    usable: () => onPath("secret-tool", environment),
    read: (slot) => ask(["lookup", ...attributes, slot]),
    write: (slot, text) => {
      const label = slot === "master" ? "Ponos vault key" : `Ponos vault key (${slot})`
      return ask(["store", `--label=${label}`, ...attributes, slot], text) !== null
    },
    clear: (slot) => {
      ask(["clear", ...attributes, slot])
    },
  }
}

/** The machine's keyring: written by the installed version on its own state, read by any other. */
export function installedKeyring(environment: Environment, ours = isInstalled()): Keyring {
  const keyring = secretTool(environment)
  return ours ? keyring : { ...keyring, write: () => false, clear: () => {} }
}

export function encodedKey(raw: Buffer): string {
  return raw.toString("base64url")
}

/** A key as it is written: base64, URL-safe or not, or hexadecimal. */
export function decodedKey(given: string): Buffer {
  const text = trim(given)
  const raw = /^[0-9a-fA-F]{64}$/.test(text) ? Buffer.from(text, "hex") : Buffer.from(text, "base64url")
  if (raw.length !== KEY_BYTES) throw new VaultError(`a vault key is ${KEY_BYTES} bytes, base64 or hex`)
  return raw
}

export class KeyStore {
  readonly path: string
  readonly #folder: string
  readonly #environment: Environment
  readonly #keyring: Keyring

  /** `folder` is the configuration directory. */
  constructor(folder: string, environment: Environment, keyring: Keyring) {
    this.#folder = folder
    this.path = join(folder, "vault.key")
    this.#environment = environment
    this.#keyring = keyring
  }

  #inKeyring(slot: KeySlot): Buffer | null {
    if (!this.#keyring.usable()) return null
    const shown = this.#keyring.read(slot)
    try {
      return shown && trim(shown) ? decodedKey(shown) : null
    } catch {
      return null // an item somebody else wrote is no key
    }
  }

  #inFile(slot: KeySlot): Buffer | null {
    try {
      return decodedKey(readFileSync(this.#file(slot), "utf8"))
    } catch (error) {
      if (errorCode(error)) return null
      throw error
    }
  }

  #file(slot: KeySlot): string {
    return slot === "master" ? this.path : `${this.path}.pending`
  }

  #writeFile(slot: KeySlot, raw: Buffer): void {
    privateDir(this.#folder)
    writeAtomic(this.#file(slot), `${encodedKey(raw)}\n`)
  }

  #keepInKeyring(raw: Buffer): boolean {
    return this.#keyring.write("master", encodedKey(raw)) && (this.#inKeyring("master")?.equals(raw) ?? false)
  }

  /** The key that is there, in the order of preference. */
  found(): Key | null {
    const kept = this.#inKeyring("master")
    if (kept) return { raw: kept, source: "keyring", where: "the system keyring (secret-tool, service ponos-vault)" }
    const given = trim(this.#environment[VAULT_KEY_VARIABLE] ?? "")
    if (given) {
      return { raw: decodedKey(given), source: "env", where: `the ${VAULT_KEY_VARIABLE} environment variable` }
    }
    const filed = this.#inFile("master")
    return filed && { raw: filed, source: "file", where: this.path }
  }

  /** A key a rotation wrote before it rewrote the vault, and did not get to promote. */
  pending(source: KeySource): Buffer | null {
    if (source === "keyring") return this.#inKeyring("pending")
    return source === "file" ? this.#inFile("pending") : null
  }

  /** A key drawn now, for a vault that has none yet: the keyring first, else the file. */
  draw(): Key {
    const raw = randomBytes(KEY_BYTES)
    if (this.#keyring.usable() && this.#keepInKeyring(raw)) {
      return { raw, source: "keyring", where: "the system keyring (secret-tool, service ponos-vault)" }
    }
    this.#writeFile("master", raw)
    return { raw, source: "file", where: this.path }
  }

  /** Where the key is kept, as the page and `doctor` say it — never the key. */
  whereabouts(): { source: KeySource | ""; where: string } {
    try {
      const { source, where } = this.found() ?? { source: "" as const, where: "" }
      return { source, where }
    } catch (error) {
      if (!(error instanceof VaultError)) throw error
      return { source: "env", where: `${VAULT_KEY_VARIABLE}: ${error.message}` }
    }
  }

  /** Keep the key a rotation is about to seal with, beside the one in use. */
  prepare(source: KeySource, raw: Buffer): void {
    if (source === "keyring" && !this.#keyring.write("pending", encodedKey(raw))) {
      throw new VaultError("the keyring refused the new key")
    }
    if (source === "file") this.#writeFile("pending", raw)
  }

  /** `raw` as the master key, where the old one was kept. */
  promote(source: KeySource, raw: Buffer): void {
    if (source === "keyring") {
      if (!this.#keyring.write("master", encodedKey(raw))) throw new VaultError("the keyring refused the new key")
      this.#keyring.clear("pending")
    } else if (source === "file") {
      this.#writeFile("master", raw)
      rmSync(this.#file("pending"), { force: true })
    }
  }

  /**
   * Make `raw` this machine's key, for a `vault.db` brought from another; where it is kept.
   * A `PONOS_VAULT_KEY` that says another key cannot be rewritten from here.
   */
  adopt(raw: Buffer, { apply = true }: { apply?: boolean } = {}): string {
    if (raw.length !== KEY_BYTES) throw new VaultError(`a vault key is ${KEY_BYTES} bytes`)
    const found = this.found()
    if (found?.raw.equals(raw)) return found.where
    if (found?.source === "env") {
      throw new VaultError(
        `${VAULT_KEY_VARIABLE} is set here and does not open the vault being brought in: ` +
          `remove it from the environment (the key then goes into ${this.path}), ` +
          "or set it to the other machine's key",
      )
    }
    if (found?.source === "keyring") {
      if (apply && !this.#keepInKeyring(raw)) throw new VaultError("the system keyring refused the vault's key")
      return found.where
    }
    if (apply) this.#writeFile("master", raw)
    return this.path
  }
}
