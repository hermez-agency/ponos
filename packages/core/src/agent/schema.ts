/**
 * What `config.toml` may say, table by table — `schema.py`.
 *
 * A floor is a floor (`interval_seconds = 0` is still one second), a word that is none
 * of the choices is still the default (a typo in `update_channel` still means
 * `release`, never `main`), and an amount left blank is still no limit. The rest is
 * refused with its key and its line: a value no rule reads, and a key no table knows —
 * a misspelt key is a setting that does nothing, and the file that holds one is a file
 * somebody believes says more than it does.
 *
 * The secrets are no key of these tables: they are read from Ponos's vault and the
 * environment (`secrets.ts`), and left out before the file is.
 */

import { VALIDATED } from "../board.ts"
import { closest } from "../similarity.ts"
import { head, length, trim } from "../text.ts"
import { network } from "./networks.ts"
import { isTable, repr, str } from "./python.ts"
import {
  address,
  chosenFrom,
  distinct,
  dollars,
  filled,
  flag,
  items,
  joined,
  key,
  named,
  oneOf,
  type Part,
  type Refusal,
  sentences,
  table,
  type Table,
  text,
  Unread,
  type Value,
  verbatim,
  whole,
  within,
} from "./reading.ts"
import { withoutSecrets } from "./secrets.ts"
import {
  BUDGET,
  CLAUDE,
  COMPUTER,
  DIGESTS,
  EVENTS,
  GITHUB_MODES,
  IDEAS_SCHEDULES,
  IDEAS_SCOPES,
  MACHINE,
  MERGE_METHODS,
  MOST_RESERVED,
  PERMISSIONS,
  PROVIDERS,
  RUNNER,
  UPDATE_CHANNELS,
  WEB,
  WEEKDAYS,
} from "./settings.ts"
import { ConfigError, lineOf, type Parsed } from "./toml.ts"

const atLeast0 = within(0)
const atLeast1 = within(1)

/** The types a list names, in the board's order; a word that is none of them is dropped. */
function forced(value: unknown): readonly string[] {
  const names = items(value).map((word) => trim(str(word)).toLowerCase())
  return VALIDATED.filter((kind) => names.includes(kind))
}

/** Addresses or networks: a typo would open nothing, silently. */
function networks(value: unknown): readonly string[] {
  return distinctOrNot(value).map((written) => {
    const read = network(written)
    if (read === null) throw new Unread(`Value error, ${repr(written)} is no address nor network`)
    return read
  })
}

function distinctOrNot(value: unknown): string[] {
  const all = typeof value === "string" ? [value] : items(value)
  return all.map((item) => trim(str(item))).filter(Boolean)
}

/** Extras, lowercased, once each; a string reads as a one-item list. */
function extras(value: unknown): readonly string[] {
  return distinct(distinctOrNot(value).map((name) => name.toLowerCase()))
}

/** Applications, once each; a string reads as a one-item list. */
function applications(value: unknown): readonly string[] {
  return distinct(typeof value === "string" ? [value] : Array.isArray(value) ? value : [])
}

/** What a browser profile may be called: a folder, a server and a word of a ticket at once. */
export const PROFILE_NAME = /^[A-Za-z0-9_-]+$/

function profileName(written: string): string {
  const name = trim(written).toLowerCase()
  if (PROFILE_NAME.test(name)) return name
  throw new Unread(`Value error, ${repr(written)} is no profile name: letters, digits, - and _ only`)
}

const runner = table("RunnerTable", {
  workspace_root: key(verbatim, "~/workspace"),
  interval_seconds: key(atLeast1, RUNNER.interval_seconds),
  max_concurrent: key(atLeast1, RUNNER.max_concurrent),
  timeout_minutes: key(atLeast1, RUNNER.timeout_minutes),
  log_max_mb: key(atLeast1, RUNNER.log_max_mb),
  wait_for_credits: key(flag, RUNNER.wait_for_credits),
  network_retries: key(atLeast0, RUNNER.network_retries),
  reply_max_per_day: key(atLeast0, RUNNER.reply_max_per_day),
  credit_reserve_percent: key(within(0, MOST_RESERVED), RUNNER.credit_reserve_percent),
  model: key(text, RUNNER.model),
  // Kept as the file wrote it: "nothing was said" and "English was asked for" are two
  // things, and `voice.ts` reads the second down to a language.
  language: key(text, RUNNER.language),
  app_language: key(text, RUNNER.app_language),
  base_branch: key(text, RUNNER.base_branch),
  force_validated: key(forced, []),
  merge_method: key<string>(oneOf(MERGE_METHODS), RUNNER.merge_method),
  local_ci: key(flag, RUNNER.local_ci),
  self_review: key(flag, RUNNER.self_review),
  unblock: key(flag, RUNNER.unblock),
  // The ideas schedule: the Planned page's dialog writes these.
  ideas_model: key(text, RUNNER.ideas_model),
  ideas_schedule: key<string>(oneOf(IDEAS_SCHEDULES), RUNNER.ideas_schedule),
  ideas_at: key(text, RUNNER.ideas_at),
  ideas_day: key<string>(oneOf(WEEKDAYS), RUNNER.ideas_day),
  ideas_every_hours: key(atLeast1, RUNNER.ideas_every_hours),
  ideas_cron: key(text, RUNNER.ideas_cron),
  ideas_scope: key<string>(oneOf(IDEAS_SCOPES), RUNNER.ideas_scope),
  ideas_projects: key(joined(", "), RUNNER.ideas_projects),
  ideas_workspace: key(flag, RUNNER.ideas_workspace),
  // More than twenty is a prompt the model answers badly, none a pass that does nothing.
  ideas_per_batch: key(within(1, 20), RUNNER.ideas_per_batch),
  ideas_skip_above: key(atLeast0, RUNNER.ideas_skip_above),
  ideas_budget_usd: key(dollars, RUNNER.ideas_budget_usd),
  ideas_notify: key(flag, RUNNER.ideas_notify),
  auto_update: key(flag, RUNNER.auto_update),
  // A typo must not quietly put an installation on every commit of `main`.
  update_channel: key<string>(oneOf(UPDATE_CHANNELS), RUNNER.update_channel),
})

const users = joined(",")

export const FILE = table("File", {
  runner,
  web: table("WebTable", {
    host: key(filled, WEB.host),
    port: key(whole, WEB.port),
    url: key(address, WEB.url),
    email: key(text, WEB.email),
    library_max_mb: key(atLeast1, WEB.library_max_mb),
    assistant_launches: key(flag, WEB.assistant_launches),
  }),
  notify: table("NotifyTable", {
    /** Null is the file saying nothing: `runner.notify` answers. */
    desktop: key<boolean | null>(flag, null),
    events: key(chosenFrom(EVENTS), EVENTS),
    digest: key<string>(oneOf(DIGESTS), "off"),
    telegram: table("TelegramTable", { chat: key(text, ""), allowed_users: key(users, "") }),
    slack: table("SlackTable", { channel: key(text, ""), allowed_users: key(users, "") }),
  }),
  claude: table("ClaudeTable", {
    // An unknown word is the file that says nothing: never an account nobody chose.
    provider: key<string>(oneOf(PROVIDERS), CLAUDE.provider),
    attribution: key(flag, CLAUDE.attribution),
  }),
  budget: table("BudgetTable", {
    daily_usd: key(dollars, BUDGET.daily_usd),
    per_ticket_usd: key(dollars, BUDGET.per_ticket_usd),
  }),
  permissions: table("PermissionsTable", {
    allowed: key(sentences, PERMISSIONS.allowed),
    ask: key(sentences, PERMISSIONS.ask),
  }),
  guards: table("GuardsTable", {
    read_only: key(sentences, []),
    forbidden: key(sentences, []),
    commands: key(sentences, []),
    allow_git: key(sentences, []),
  }),
  vault: table("VaultTable", {
    provider: key((value) => trim(str(value)).toLowerCase() || "env", "env"),
  }),
  install: table("InstallTable", { extras: key(extras, []) }),
  browsers: named(
    table("BrowserProfileTable", { folder: key(text, ""), identity: key(text, "") }),
    profileName,
  ),
  machine: table("MachineTable", {
    desktop: key(text, MACHINE.desktop),
    networks: key(networks, MACHINE.networks),
    unblock_minutes: key(atLeast1, MACHINE.unblock_minutes),
  }),
  computer: table("ComputerTable", {
    enabled: key(flag, COMPUTER.enabled),
    tickets: key(flag, COMPUTER.tickets),
    command: key(text, COMPUTER.command),
    background: key(applications, COMPUTER.background),
    foreground: key(applications, COMPUTER.foreground),
  }),
  github: named(key(verbatim, "")),
  github_access: table("GithubAccessTable", {
    mode: key<string>(oneOf(GITHUB_MODES), ""),
    token_item: key(text, ""),
  }),
})
export type File = Value<typeof FILE>

/**
 * Tables passed over rather than refused: `[speech]` set up a voice taken out since,
 * and an installation that still has it starts and updates as before.
 */
export const IGNORED_TABLES: readonly string[] = ["speech"]

// -- what is said when it does not read --------------------------------------------

function isTablePart(part: Part<unknown> | undefined): part is Table<Record<string, Part<unknown>>> {
  return part !== undefined && "parts" in part
}

/** What is said of a key, or a table, that is no part of the file. */
function unknown(where: readonly string[], value: unknown): string {
  const name = where.join(".")
  let known: Record<string, Part<unknown>> = FILE.parts
  for (const step of where.slice(0, -1)) {
    const part = Object.hasOwn(known, step) ? known[step] : undefined
    if (!isTablePart(part)) break
    known = part.parts
  }
  const close = closest(where.at(-1) ?? "", Object.keys(known))
  const hint = close ? ` (did you mean ${[...where.slice(0, -1), close].join(".")}?)` : ""
  const what = isTable(value) ? `[${name}] is not a table` : `${name} is not a key`
  return `${what} of config.toml${hint} — ponos config converts a file an older version wrote`
}

/** “runner.port = 'x' — Input should be a valid integer…”. */
function said({ where, value, why }: Refusal): string {
  if (why === null) return unknown(where, value)
  const given = repr(value)
  return `${where.join(".")} = ${length(given) > 60 ? `${head(given, 57)}…` : given} — ${why}`
}

/**
 * The file, validated — or a ConfigError with a line per value that is not read. The
 * first line is the one the console shows when a save is refused; the others are
 * indented under it, in the order of the file.
 */
export function readFile(raw: Parsed, written: string, path: string): File {
  const at = (line: number) => (line ? `${path}, line ${line}` : path)
  if (Object.hasOwn(raw, "notion")) {
    throw new ConfigError(
      `${at(lineOf(written, ["notion"]))}: [notion] — Ponos no longer works with Notion: the board ` +
        "is ponos.db. Remove this table and every [notion.…] one from the file (ponos config does)",
    )
  }
  const refused: Refusal[] = []
  const kept = Object.entries(withoutSecrets(raw)).filter(([name]) => !IGNORED_TABLES.includes(name))
  const file = FILE.read(Object.fromEntries(kept), [], refused)
  if (refused.length === 0) return file
  const told = refused
    .map((refusal) => ({ line: lineOf(written, refusal.where), refusal }))
    .toSorted((one, other) => one.line - other.line)
    .map(({ line, refusal }) => `${at(line)}: ${said(refusal)}`)
  throw new ConfigError(told.join("\n  "))
}
