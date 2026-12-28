/**
 * The configuration file, as the settings page draws it and saves it — `web/settings.py`.
 *
 * - **The file's own words, not the loader's**: a field shows what the file says, and beside
 *   it what the runner uses when the file says nothing. Clearing a field takes its line away.
 * - **A secret never leaves**: a token is said as "set, ending in …f3a2", and comes back only
 *   when somebody types another. `ConfigFile` keeps it in the vault.
 * - **Nothing the page says is trusted**: what the loader would repair in silence is refused.
 */

import { Invalid, type Kind, KINDS, trim } from "@ponos/core"
import {
  type Config,
  type Docker,
  docker,
  EVENTS,
  forcesValidation,
  type Parsed,
  providerOf,
  readRaw,
  secret,
  type SecretKey,
  SECRETS,
  section,
  standingProvider,
  type Writable,
} from "@ponos/core/agent"
import { type ConfigChange, ProjectSettings, quietly, Spending } from "@ponos/db"

import { text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import type { UsageRead } from "./daemon.ts"
import { orWithout } from "./projects.ts"
import { GROUPS, SECTIONS, type SettingField } from "./settings-fields.ts"

type Fields = Readonly<Record<string, unknown>>

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value)

const nameOf = ({ table, key }: SettingField) => `${table}.${key}`
const NAMED = new Map(SECTIONS.flatMap(({ fields }) => fields.map((field) => [nameOf(field), field])))

/** The switches of the validation card are one key of the file, the list `runner.force_validated`. */
const FORCED = "force_validated_"
/** "Stop at 95 %" is said the other way round by the file, which keeps the share held back. */
const STOP = "runner.credit_stop_percent"

const isWhole = (value: unknown): value is number | bigint => typeof value === "bigint" || Number.isInteger(value)

// -- what the page is shown ------------------------------------------------------

/** What the file says of a field, undefined when it says nothing. */
function statedIn(raw: Parsed, stored: Readonly<Record<string, string>>, field: SettingField): unknown {
  const { table, key, kind } = field
  if (kind === "secret") return stored[SECRETS[nameOf(field) as SecretKey]]
  const runner = section(raw, "runner")
  if (nameOf(field) === STOP) {
    const kept = runner["credit_reserve_percent"]
    return isWhole(kept) ? 100 - Number(kept) : undefined
  }
  if (key.startsWith(FORCED)) {
    const listed = runner["force_validated"]
    if (!Array.isArray(listed)) return undefined
    return listed.map((one) => trim(String(one)).toLowerCase()).includes(key.slice(FORCED.length))
  }
  return section(raw, table)[key]
}

/** What the runner uses when the file says nothing: read off the configuration, so that it cannot drift. */
function fallbackOf(config: Config, field: SettingField): unknown {
  if (nameOf(field) === STOP) return 100 - config.runner.credit_reserve_percent
  if (nameOf(field) === "claude.provider") return providerOf(config)
  // A channel and the budget have nothing defaulted into them.
  if (field.table === "budget" || field.table.includes(".")) return ""
  const holder = config[field.table as keyof Config] as Fields
  return holder[field.key] ?? ""
}

/** Enough of a token to recognise it by, and not enough to use it. An example, `xxxx`, is none at all. */
function previewOf(value: string): string {
  const said = trim(value)
  if (!said || said.includes("xxxx")) return ""
  return said.length > 8 ? `…${said.slice(-4)}` : "set"
}

/** Why what needs Docker cannot be turned on here, "" when it can. */
export function withoutDocker({ running, installed }: Docker): string {
  if (running) return ""
  return installed
    ? "Docker is installed, but its daemon does not answer: start it to turn this on."
    : "Docker is not installed on this machine: this cannot be turned on without it."
}

function valueShown({ kind }: SettingField, stated: unknown): unknown {
  switch (kind) {
    case "secret":
      return ""
    case "events":
    case "lines":
      return Array.isArray(stated) ? stated.map(String) : null
    case "bool":
      return stated === undefined ? null : Boolean(stated)
    case "int":
      return isWhole(stated) ? Number(stated) : null
    default:
      return stated === undefined ? "" : String(stated)
  }
}

interface Read {
  console: PonosConsole
  raw: Parsed
  stored: Readonly<Record<string, string>>
  unavailable: string
}

function fieldShown({ console, raw, stored, unavailable }: Read, field: SettingField) {
  const { config, machine } = console
  const variable = (name: string) => trim(machine.environment[name] ?? "")
  const stated = statedIn(raw, stored, field)
  const name = nameOf(field)
  const shown = {
    name,
    kind: field.kind,
    label: field.label,
    help: field.help ?? "",
    choices: field.choices ?? [],
    options: field.options ?? {},
    advanced: field.advanced ?? false,
    fallback: fallbackOf(config, field),
    after: field.after ?? "",
    stated: stated !== undefined,
    unit: field.unit ?? "",
    placeholder: field.placeholder ?? "",
    grid: field.grid ?? "",
    short: field.short ?? "",
    // A field the environment overrides is one you can retype all day.
    environment: field.environment && variable(field.environment) ? field.environment : "",
    unavailable: field.needs ? unavailable : "",
    value: valueShown(field, stated),
  }
  if (field.kind !== "secret") return shown
  const key = name as SecretKey
  // The one the runner uses, even when the environment gave it.
  const used = secret(key, machine, stored, () => {})
  const given = variable(SECRETS[key])
  return { ...shown, fallback: "", environment: given && given === used ? SECRETS[key] : "", preview: previewOf(used), variable: SECRETS[key] }
}

const UNREAD: UsageRead = { windows: [], readAt: 0, lastRead: 0 }

/** Every setting the file holds, secrets aside, and the projects that decide their validation themselves. */
export async function settingsView(console: PonosConsole) {
  const { board, config, configFile, daemon, state } = console
  const raw = readRaw(configFile.path)
  const [found, usage] = await Promise.all([docker(), orWithout(UNREAD, () => daemon.usage())])
  const read: Read = { console, raw, stored: configFile.keptSecrets(), unavailable: withoutDocker(found) }
  const spending = new Spending(board, state, (line, error) => console.journal(line, error instanceof Error ? error : undefined))
  const { daily_usd, per_ticket_usd } = config.budget
  return {
    budget: { daily_usd, per_ticket_usd, proposal: quietly(null, () => spending.proposal()) },
    usage: {
      windows: usage.windows.map(({ name, percent, resetsAt }) => ({ name, percent, resets_at: resetsAt })),
      read_at: usage.readAt,
      last_read: usage.lastRead,
    },
    path: configFile.path,
    // Read, or there would be no page: nothing in it leaves the runner without a board.
    usable: true,
    problem: "",
    groups: GROUPS,
    folds: [],
    sections: SECTIONS.map(({ key, title, blurb, pairs = "", group, layout = "", fields }) => {
      return { key, title, blurb, pairs, group, fold: "", layout, fields: fields.map((field) => fieldShown(read, field)) }
    }),
    docker: { available: found.running, installed: found.installed },
    github: Object.entries(section(raw, "github"))
      .toSorted(([one], [other]) => (one < other ? -1 : Number(one > other)))
      .map(([name, value]) => ({ name, value: String(value) })),
    own_validation: new ProjectSettings(board).owningValidation(),
  }
}

/** The validation card's switches, as they are worded there: a project's own page draws the same. */
export function validationFields() {
  const { fields = [] } = SECTIONS.find(({ key }) => key === "validation") ?? {}
  return fields.map((field) => {
    return { kind: field.key.slice(FORCED.length), name: nameOf(field), label: field.label, help: field.help ?? "" }
  })
}

// -- what it sends ---------------------------------------------------------------

function wholeOf({ label, minimum = 0, maximum = 0 }: SettingField, offered: unknown): number {
  if (typeof offered !== "string" && !Number.isInteger(offered)) throw new Invalid(`${label}: a number`)
  const said = trim(String(offered))
  if (!/^[+-]?\d+$/.test(said)) throw new Invalid(`${label}: “${String(offered)}” is not a number`)
  const number = Number(said)
  if (number < Math.max(minimum, 0)) throw new Invalid(`${label}: ${minimum} at the least`)
  if (maximum && number > maximum) throw new Invalid(`${label}: ${maximum} at the most`)
  return number
}

function listOf({ kind, label }: SettingField, offered: unknown): string[] {
  if (!Array.isArray(offered)) throw new Invalid(`${label}: a list`)
  // An empty list is an answer: removed instead, it would bring the defaults back.
  if (kind === "lines") return offered.map((one) => text(one).split(/\s+/).filter(Boolean).join(" ")).filter(Boolean)
  const chosen = offered.map((one) => trim(text(one)).toLowerCase())
  const unknown = chosen.find((one) => !EVENTS.some((known) => known === one))
  if (unknown !== undefined) throw new Invalid(`${label}: no such moment “${unknown}”`)
  return EVENTS.filter((one) => chosen.includes(one))
}

function amountOf({ label, minimum = 0 }: SettingField, said: string): number {
  // The loader reads a typo as "no limit".
  const amount = Number(said.replace(",", "."))
  if (Number.isNaN(amount)) throw new Invalid(`${label}: “${said}” is not an amount`)
  if (amount < 0 || amount === Infinity) throw new Invalid(`${label}: ${minimum} at the least`)
  return amount
}

/** One value as the file may hold it, null to take its line away. */
function valueOf(field: SettingField, offered: unknown): Writable | null {
  const { choices = [], kind, label, table } = field
  if (offered === null) return null
  if (kind === "bool") {
    if (typeof offered !== "boolean") throw new Invalid(`${label}: yes or no`)
    return offered
  }
  if (kind === "int") return wholeOf(field, offered)
  if (kind === "events" || kind === "lines") return listOf(field, offered)
  const said = trim(text(offered))
  if (table === "budget" && said) return amountOf(field, said)
  if (kind === "choice" && said && !choices.includes(said)) throw new Invalid(`${label}: one of ${choices.join(", ")}`)
  return said || null
}

/** The rows of `[github]` as the page now has them, all of them: one no longer there goes away. */
function githubChanges(raw: Parsed, offered: unknown): ConfigChange[] {
  const table = "github"
  if (!Array.isArray(offered) || !offered.every(isFields)) throw new Invalid(`${table}: a list of {name, value}`)
  const wanted = new Map<string, string>()
  for (const row of offered) {
    const [name, value] = [trim(text(row["name"])), trim(text(row["value"]))]
    // A row somebody started and left.
    if (!name && !value) continue
    if (!name) throw new Invalid(`a ${table} row set to ${value} has no name`)
    if (!value) throw new Invalid(`“${name}” maps to nothing — fill it in, or remove the row`)
    if (wanted.has(name)) throw new Invalid(`“${name}” is named twice`)
    wanted.set(name, value)
  }
  const gone = Object.keys(section(raw, table)).filter((name) => !wanted.has(name))
  return [...gone.map((key) => ({ table, key, value: null })), ...[...wanted].map(([key, value]) => ({ table, key, value }))]
}

/** The list the validation switches make; one left alone says what the runner does today. */
function forcedChange({ runner }: Config, given: ReadonlyMap<string, boolean>): ConfigChange {
  const on = (kind: Kind) => given.get(kind) ?? forcesValidation(runner, kind)
  return { table: "runner", key: "force_validated", value: KINDS.filter(on) }
}

/** The providers that are a key, as they are named in a sentence. */
export const KEY_NAMES = { api_key: "Anthropic API key", openrouter: "OpenRouter" } as const

/** Refuse the CLI, or the empty choice that means it, while only another provider answers. */
async function keepAnswering({ config, daemon }: PonosConsole): Promise<void> {
  const standing = standingProvider(config)
  if (!standing || (await daemon.claude()).ok) return
  const why = `the sessions stay on ${KEY_NAMES[standing]}, which answers them`
  throw new Invalid(`Claude Code is not signed in: ${why}. Sign in first, then choose it again.`)
}

/**
 * Apply what the page sent, all of it or nothing. Only the keys it names are touched: that is
 * what makes a secret safe to leave blank, since blank is never sent.
 */
export async function saveSettings(console: PonosConsole, given: Fields) {
  const { config, configFile, hub, watch } = console
  const offered = given["settings"] ?? {}
  if (!isFields(offered)) throw new Invalid("settings: a table of name → value")
  const changes: ConfigChange[] = []
  const touched: SettingField[] = []
  const forced = new Map<string, boolean>()
  for (const [name, said] of Object.entries(offered)) {
    const field = NAMED.get(name)
    if (!field) throw new Invalid(`no such setting: ${name}`)
    const value = valueOf(field, said)
    const why = value === true && field.needs ? withoutDocker(await docker()) : ""
    if (why) throw new Invalid(`${name}: ${why}`)
    if (name === "claude.provider" && (value === null || value === "cli")) await keepAnswering(console)
    touched.push(field)
    if (name === STOP) changes.push({ table: "runner", key: "credit_reserve_percent", value: value === null ? null : 100 - Number(value) })
    else if (field.key.startsWith(FORCED)) forced.set(field.key.slice(FORCED.length), value === true)
    else changes.push({ table: field.table, key: field.key, value })
  }
  if (forced.size > 0) changes.push(forcedChange(config, forced))
  if ("github" in given) changes.push(...githubChanges(readRaw(configFile.path), given["github"]))
  const saved = changes.length > 0 ? configFile.edit(changes) : []
  if (saved.length > 0) {
    hub.publish("settings", { saved })
    watch.nudge()
  }
  // Only for what moved: a notice about a restart you do not need is one you stop reading.
  const after = touched.filter((field) => saved.includes(nameOf(field))).map((field) => field.after ?? "")
  return { saved, after: [...new Set(after)].filter(Boolean).toSorted() }
}
