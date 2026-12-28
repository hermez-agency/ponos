import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

import { onTestFinished } from "vitest"

import {
  type Database,
  type Keyring,
  type KeySlot,
  Ledger,
  type LedgerOptions,
  openDatabase,
  Vault,
} from "../src/index.ts"

/** When what a case was given goes: with the case, or with the whole file for `afterAll`. */
type AtTheEnd = (over: () => void) => void

/** A folder of the case's own, gone with it. */
export function folder(atTheEnd: AtTheEnd = onTestFinished): string {
  const path = mkdtempSync(join(tmpdir(), "ponos-db-"))
  atTheEnd(() => rmSync(path, { recursive: true, force: true }))
  return path
}

/** A home of the case's own: its state and its configuration, no keyring in reach. */
export interface Home {
  state: string
  config: string
  environment: Record<string, string>
}

export function home(atTheEnd?: AtTheEnd): Home {
  const root = folder(atTheEnd)
  const [state, config, bin] = [join(root, "state", "ponos"), join(root, "config", "ponos"), join(root, "bin")]
  for (const path of [state, config, bin]) mkdirSync(path, { recursive: true })
  // Never the machine's own PATH: `secret-tool` on it answers for the installed Ponos.
  for (const tool of ["git", "flock"]) {
    const found = (process.env["PATH"] ?? "").split(delimiter).find((one) => existsSync(join(one, tool)))
    if (found) symlinkSync(join(found, tool), join(bin, tool))
  }
  const environment = {
    HOME: root,
    PATH: bin,
    XDG_STATE_HOME: join(root, "state"),
    XDG_CONFIG_HOME: join(root, "config"),
  }
  return { state, config, environment }
}

export function board(state = folder()): Database {
  const opened = openDatabase(join(state, "ponos.db"))
  onTestFinished(() => opened.close())
  return opened
}

export function ledger(on: Database, options: Partial<LedgerOptions> = {}): Ledger {
  return new Ledger(on, { mask: (text) => text, ...options })
}

/** A keyring of the case's own; `refuses` is one that cannot be written. */
export function fakeKeyring({ usable = true, refuses = false } = {}): Keyring & { held: Map<KeySlot, string> } {
  const held = new Map<KeySlot, string>()
  return {
    held,
    usable: () => usable,
    read: (slot) => held.get(slot) ?? null,
    write: (slot, text) => {
      if (!refuses) held.set(slot, text)
      return !refuses
    },
    clear: (slot) => {
      held.delete(slot)
    },
  }
}

export function vault({ state, config, environment }: Home, keyring: Keyring = fakeKeyring({ usable: false })): Vault {
  return new Vault({ state, config, environment, keyring })
}

/** What a Ponos of before 2.0 left on a machine: `tables` a row or two in every table, `vault`, `settings`. */
export function before(what: "tables" | "vault" | "settings"): Home {
  const at = home()
  const archive = join(import.meta.dirname, "boards", `${what}.tar.gz`)
  const root = at.environment["HOME"] ?? ""
  execFileSync("tar", ["-xzf", archive, "-C", root])
  return at
}
