/**
 * The secrets of the configuration, which are never in its file — `config.SECRETS`.
 *
 * `config.toml` is a file one opens in an editor, pastes into a ticket, copies into an
 * image: a secret has no business going wherever it goes. They live in Ponos's own
 * vault, or in the environment. Which of the two wins depends on who wrote it last. The
 * console writes the vault, and a key somebody has just typed must not lose to one a
 * compose file was started with weeks ago: the vault wins. The console's password goes
 * the other way round — the environment is how a container claims a console before
 * anybody arrives.
 */

import { lines, said, trim } from "../text.ts"
import { type Installation, variable } from "./paths.ts"
import { isTable } from "./python.ts"
import { type Parsed, section, writeLine } from "./toml.ts"

/** Where `config.toml` used to hold each, and the name it holds now. */
export const SECRETS = {
  "web.token": "PONOS_WEB_TOKEN",
  "web.password": "PONOS_WEB_PASSWORD",
  "notify.telegram.token": "PONOS_TELEGRAM_TOKEN",
  "notify.slack.token": "PONOS_SLACK_TOKEN",
  "claude.api_key": "ANTHROPIC_API_KEY",
  "openrouter.key": "OPENROUTER_API_KEY",
  "github_access.token": "PONOS_GITHUB_TOKEN",
  "machine.second_factor": "PONOS_MACHINE_TOTP",
} as const
export type SecretKey = keyof typeof SECRETS
export const SECRET_KEYS = Object.keys(SECRETS) as SecretKey[]

/** The one the environment wins for. */
const ENVIRONMENT_FIRST: SecretKey = "web.password"

/** The key Ponos's own vault is opened with, when the environment gives it. */
export const VAULT_KEY_VARIABLE = "PONOS_VAULT_KEY"

/** The variables that are the runner's own: never a project's, from any vault. */
export const RESERVED_VARIABLES: ReadonlySet<string> = new Set([
  ...Object.values(SECRETS),
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_AUTH_TOKEN",
  VAULT_KEY_VARIABLE,
])

/** Ponos's own secrets as its vault keeps them, `NAME → value`. */
export type Stored = Readonly<Record<string, string>>

function split(key: SecretKey): [string, string] {
  const dot = key.lastIndexOf(".")
  return [key.slice(0, dot), key.slice(dot + 1)]
}

/**
 * One secret, from the vault (`stored`) or the environment. Both are handed to
 * `remember`, to be masked wherever the runner writes: the one that loses is no less a
 * secret for it.
 */
export function secret(
  key: SecretKey,
  machine: Installation,
  stored: Stored,
  remember: (value: string) => void,
): string {
  const environment = variable(machine, SECRETS[key])
  const written = trim(Object.hasOwn(stored, SECRETS[key]) ? (stored[SECRETS[key]] ?? "") : "")
  for (const value of [environment, written]) if (value) remember(value)
  return key === ENVIRONMENT_FIRST ? environment || written : written || environment
}

/**
 * The secrets a parsed `config.toml` still holds, which `load` ignores. An empty value
 * is only where one used to go.
 */
export function exposed(raw: Parsed): SecretKey[] {
  return SECRET_KEYS.filter((key) => {
    const [table, name] = split(key)
    const found = section(raw, table)
    return Object.hasOwn(found, name) && trim(said(found[name])) !== ""
  })
}

/** Of the keys a secret may sit at, those the file writes with nothing in them. */
export function emptied(raw: Parsed): SecretKey[] {
  const held = exposed(raw)
  return SECRET_KEYS.filter((key) => {
    const [table, name] = split(key)
    return Object.hasOwn(section(raw, table), name) && !held.includes(key)
  })
}

/** The text without the lines of those secrets. One in an inline table is out of reach, and stays. */
export function scrubbed(text: string, keys: readonly SecretKey[]): string {
  return keys.reduce((left, key) => writeLine(left, ...split(key), null), text)
}

/**
 * The parsed file less the secrets it may still hold, and the tables only they made:
 * `[openrouter]` was a table for its key alone, and nothing of it is left.
 */
export function withoutSecrets(raw: Parsed): Parsed {
  return SECRET_KEYS.reduce((left, key) => without(left, key.split(".")), raw)
}

/** The table without that key, nor any table this empties; itself when it has no such key. */
function without(from: Parsed, [step = "", ...rest]: readonly string[]): Parsed {
  if (rest.length === 0) return Object.fromEntries(Object.entries(from).filter(([name]) => name !== step))
  const inner = Object.hasOwn(from, step) ? from[step] : undefined
  if (!isTable(inner)) return from
  const left = without(inner, rest)
  return Object.fromEntries(
    Object.entries(from).flatMap(([name, value]) => {
      if (name !== step) return [[name, value]]
      return Object.keys(left).length > 0 ? [[name, left]] : []
    }),
  )
}

const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/

/**
 * A `secrets.env` from before the vault, as `NAME → value` — the shape compose's
 * `env_file`, systemd's `EnvironmentFile` and a shell's `source` all read.
 */
export function readSecrets(text: string): Record<string, string> {
  const found: [string, string][] = []
  for (const line of lines(text)) {
    const [, name, written] = ASSIGNMENT.exec(line) ?? []
    if (name === undefined || written === undefined) continue
    let value = trim(written)
    if (/^'.*'$/.test(value) && value.length > 1) value = value.slice(1, -1)
    else if (/^".*"$/.test(value) && value.length > 1) value = value.slice(1, -1).replace(/\\(.)/g, "$1")
    found.push([name, value])
  }
  return Object.fromEntries(found)
}
