/**
 * The keys a ticket's session works with, read where they live — the providers of
 * `vault.py`.
 *
 * A secret is never written anywhere Ponos reads from: it stays in the keyring, `pass`,
 * Bitwarden, the environment or Ponos's own vault, and `[vault]` says, project by project,
 * which of them a session may have. Every provider but the last is a command the machine
 * already has. **A value read is a value masked.**
 */

import { spawnSync } from "node:child_process"

import { trim } from "@ponos/core"
import { type VAULT_PROVIDERS } from "@ponos/core/agent"

import { isReserved, SHORTEST } from "./vault-entry.ts"
import { type Environment, onPath, TIMEOUT, VaultError } from "./vault-key.ts"
import type { Vault } from "./vault.ts"

export type ProviderName = (typeof VAULT_PROVIDERS)[number]

export interface SecretProvider {
  /** "" for an item it has not; throws `VaultError` when it cannot be asked at all. */
  read: (item: string) => string
  /** Why it cannot be used here, or "" when it can. */
  unavailable: () => string
}

export type Providers = Readonly<Record<ProviderName, SecretProvider>>

/** "" when the command failed for want of the item, which each says in its own words. */
function unless(absent: (message: string) => boolean, work: () => string): string {
  try {
    return work()
  } catch (error) {
    if (error instanceof VaultError && absent(error.message)) return ""
    throw error
  }
}

/** Every provider `[vault]` may name. `stored` are Ponos's own secrets, asked after the environment. */
export function providers(vault: Vault, environment: Environment, stored: Readonly<Record<string, string>>): Providers {
  const ask = (command: string, args: string[], more: Environment = {}): string => {
    const env = { ...environment, ...more }
    const done = spawnSync(command, args, {
      env,
      encoding: "utf8",
      timeout: TIMEOUT,
      stdio: ["ignore", "pipe", "pipe"],
    })
    if (done.error) {
      const slow = "code" in done.error && done.error.code === "ETIMEDOUT"
      const why = slow ? `did not answer in ${TIMEOUT / 1000}s — locked?` : "is not installed"
      throw new VaultError(`${command} ${why}`)
    }
    // The command's own words, which never hold the value: it was not found.
    if (done.status !== 0) throw new VaultError(`${command}: ${trim(done.stderr).slice(0, 200) || done.status}`)
    return done.stdout
  }
  const installed = (command: string, otherwise: string) => () => (onPath(command, environment) ? "" : otherwise)
  const known = (name: string) => environment[name] || stored[name] || ""

  return {
    env: { read: known, unavailable: () => "" },
    keyring: {
      // A bare name is what Python's `keyring` writes; `attribute=value` pairs find anything else.
      read: (item) => {
        const pairs = trim(item).split(/\s+/).flatMap((pair) => pair.split(/=(.*)/s).slice(0, 2))
        const attributes = item.includes("=") ? pairs : ["service", "ponos", "username", item]
        return unless(
          (message) => message === "secret-tool: 1",
          () => ask("secret-tool", ["lookup", ...attributes]).replace(/\n+$/, ""),
        )
      },
      unavailable: installed("secret-tool", "secret-tool is not installed (libsecret-tools)"),
    },
    pass: {
      read: (item) =>
        unless(
          (message) => message.includes("is not in the password store"),
          () => ask("pass", ["show", item]).split("\n", 1)[0] ?? "",
        ),
      unavailable: installed("pass", "pass is not installed"),
    },
    bitwarden: {
      read: (item) => {
        const session = known("BW_SESSION")
        if (!session) throw new VaultError("bw is locked: no BW_SESSION (bw unlock --raw)")
        return unless(
          (message) => message.includes("Not found"),
          () => trim(ask("bw", ["get", "password", item, "--nointeraction"], { BW_SESSION: session })),
        )
      },
      unavailable: installed("bw", "bw is not installed (Bitwarden CLI)"),
    },
    ponos: {
      read: (item) => {
        try {
          return vault.value(item)
        } catch (error) {
          if (error instanceof VaultError) throw error
          const why = error instanceof Error ? error.message : error
          throw new VaultError(`the vault of Ponos cannot be read: ${why}`, { cause: error })
        }
      },
      unavailable: () => vault.problem(),
    },
  }
}

/**
 * The provider and the item an entry names: `pass:hermez/npm`, or just `hermez/npm`. A
 * prefix is a provider only when it is one: an item may well hold a colon of its own.
 */
export function whereIs(item: string, otherwise: string): { provider: string; item: string } {
  const [, prefix = "", rest = ""] = /^(env|keyring|pass|bitwarden|ponos):(.+)$/s.exec(item) ?? []
  return prefix ? { provider: prefix, item: rest } : { provider: otherwise, item }
}

/** Why `[vault]` cannot hand that variable over, or "" when it can. */
export function vaultProblem(variable: string, item: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable)) return `'${variable}' is not an environment variable name`
  if (isReserved(variable)) return `${variable} is the runner's own, and is not handed to a project`
  return trim(item) ? "" : `${variable} names no item to read`
}

/**
 * Every secret a project is granted, read and remembered. One that cannot be read is left
 * out and said, never a reason to stop the ticket.
 */
export function readSecretsOf(
  granted: Readonly<Record<string, string>>,
  otherwise: string,
  from: Providers,
  remember: (value: string) => void,
): { values: Record<string, string>; missing: string[] } {
  const values: Record<string, string> = {}
  const missing: string[] = []
  for (const [variable, entry] of Object.entries(granted)) {
    const { provider, item } = whereIs(entry, otherwise)
    try {
      const value = readOne(from, provider, item)
      remember(value)
      values[variable] = value
    } catch (error) {
      if (!(error instanceof VaultError)) throw error
      missing.push(`${variable} (${provider}: ${error.message})`)
    }
  }
  return { values, missing }
}

function readOne(from: Providers, name: string, item: string): string {
  if (!Object.hasOwn(from, name)) {
    throw new VaultError(`no secret provider called '${name}' (${Object.keys(from).join(", ")})`)
  }
  const value = from[name as ProviderName].read(item)
  if (!value) throw new VaultError("no such item")
  // The user of a login of Ponos's vault is no secret, and is given however short.
  const open = name === "ponos" && item.endsWith("_USER")
  if (value.length < SHORTEST && !open) throw new VaultError("too short to be masked")
  return value
}
