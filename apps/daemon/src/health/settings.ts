/**
 * What `config.toml` says, read for what would surprise — `health/settings.py`: each table
 * read against what the runner will do with it.
 */

import { existsSync, statSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { BUDGET_MIN_DAYS, cents, KINDS, knownLanguage, nextPass, scheduleProblem, trim, understood } from "@ponos/core"
import { type Config, forcesValidation, interfaceLanguage, network, VAULT_PROVIDERS } from "@ponos/core/agent"
import { EXPIRING_DAYS, isVaultFailure, megabytes, quietly, readSecretsOf, type Vault, vaultProblem, whereIs } from "@ponos/db"

import { check, type CheckDetails, fix, type HealthCheck, type HealthDesk, minuteOf, reason } from "./check.ts"

type Asked = Pick<HealthDesk, "config" | "library" | "masking" | "providers" | "settings" | "spending" | "vault">
type State = HealthCheck["state"]

export function settingsChecks(desk: Asked): HealthCheck[] {
  const { config, library, vault } = desk
  return [
    budgetCheck(desk),
    ...secretChecks(config, vault),
    ...languageChecks(config.runner),
    ...validationChecks(desk),
    selfReviewCheck(config.runner),
    attributionCheck(config.claude),
    ...grantChecks(desk),
    ...vaultChecks(vault),
    ...consoleChecks(config, library.used()),
    ...ideasChecks(config.runner),
  ]
}

// -- the spending ------------------------------------------------------------------

const CLI_AMOUNTS =
  "These amounts are the ones the Claude CLI reports: on a subscription, they are not necessarily what you pay."

/** The spending limits: said when there is none, with a figure to start from. */
export function budgetCheck({ config, spending }: Pick<Asked, "config" | "spending">): HealthCheck {
  const title = "Spending limits"
  const { daily_usd: daily, per_ticket_usd: ticket } = config.budget
  const params = { daily: cents(daily), ticket: cents(ticket) }
  if (daily > 0) {
    const said =
      ticket > 0 ? "Daily limit ${{daily}}, ${{ticket}} a session." : "Daily limit ${{daily}}, none a session."
    return check("settings.budget", "ok", title, said, { params, cause: CLI_AMOUNTS })
  }
  const said =
    ticket > 0
      ? "No daily spending limit is set, only ${{ticket}} a session: nothing stops a day that runs away."
      : "No spending limit is set: nothing stops a day or a session that runs away."
  const proposed = quietly(null, () => spending.proposal())
  const last = "Set it in Settings, Models and costs, or under [budget] in config.toml."
  if (!proposed) {
    return check("settings.budget", "warn", title, said, {
      params: { ...params, least: String(BUDGET_MIN_DAYS) },
      cause: CLI_AMOUNTS,
      steps: ["Not enough history to propose an amount yet: {{least}} days with spending are needed.", last],
    })
  }
  const { daily_usd, days, discarded, fence, highest } = proposed
  return check("settings.budget", "warn", title, said, {
    params: {
      ...params,
      proposed: daily_usd.toFixed(0),
      highest: cents(highest),
      days: String(days),
      fence: cents(fence),
      discarded: String(discarded),
    },
    cause: CLI_AMOUNTS,
    steps: [
      "Proposed: budget.daily_usd = {{proposed}}, the highest ordinary day of the last 30 (${{highest}}) plus 20 %, rounded up to the next $5.",
      "Days with spending counted: {{days}}. Outliers set aside, above ${{fence}}: {{discarded}}.",
      last,
    ],
  })
}

// -- the secrets and the languages -----------------------------------------------------

const inClear = (said: string, params: Record<string, string>) =>
  check("settings.secrets", "error", "Secrets", said, {
    params,
    steps: ["Start Ponos once (`ponos run`, or the console) to move them."],
  })

/** Where the secrets are: in Ponos's vault or the environment, never in clear in a file. */
export function secretChecks({ exposed, path }: Pick<Config, "exposed" | "path">, vault: Pick<Vault, "ownNames">): HealthCheck[] {
  const legacy = join(dirname(path), "secrets.env")
  const found = [
    ...(exposed.length > 0
      ? [
          inClear("{{file}} still holds {{keys}}: ignored, and moved into Ponos's vault at the next launch.", {
            file: path,
            keys: exposed.join(", "),
          }),
        ]
      : []),
    ...(existsSync(legacy)
      ? [
          inClear(
            "{{target}} still holds secrets in clear: moved into Ponos's vault, and deleted, at the next launch.",
            { target: legacy },
          ),
        ]
      : []),
  ]
  if (found.length > 0) return found
  const file = basename(path)
  const names = unlessUnread<string[]>([], () => vault.ownNames())
  if (names.length > 0) {
    const params = { file, names: names.join(", ") }
    return [check("settings.secrets", "ok", "Secrets", "No secret in {{file}}: Ponos's vault holds {{names}}.", { params })]
  }
  const said = "No secret in {{file}}, none in Ponos's vault either: the environment holds them."
  return [check("settings.secrets", "ok", "Secrets", said, { params: { file } })]
}

/** What the vault answers, or `otherwise` when it does not open: another check says why. */
function unlessUnread<T>(otherwise: T, ask: () => T): T {
  try {
    return ask()
  } catch (error) {
    if (!isVaultFailure(error)) throw error
    return otherwise
  }
}

const LANGUAGE_NAMES = { en: "English", fr: "French" }

/**
 * Which language the reports and the console are in — and a name nobody speaks, read as
 * English rather than refused: right for a run, wrong to keep quiet about, since `de` would
 * otherwise look like a setting that does nothing.
 */
export function languageChecks(runner: Config["runner"]): HealthCheck[] {
  const { app_language, language } = runner
  const unknown = Object.entries({ language, app_language })
    .filter(([, asked]) => asked && !knownLanguage(asked))
    .map(([key, asked]) =>
      check(
        "settings.language",
        "warn",
        "Language",
        "runner.{{key}} = “{{asked}}” is not a language spoken here: it is read as English.",
        { params: { key, asked } },
      ),
    )
  const shown = interfaceLanguage(runner)
  const params = {
    reports: language ? LANGUAGE_NAMES[understood(language)] : "English",
    console: shown ? LANGUAGE_NAMES[understood(shown)] : "the browser's language",
  }
  const said = language
    ? "Reports in {{reports}}, sessions told to write in it; the console in {{console}}."
    : "Reports in English, sessions answer in the ticket's language; the console in {{console}}."
  return [...unknown, check("settings.language", "info", "Language", said, { params })]
}

// -- how far work goes on its own ----------------------------------------------------------

const named = (projects: readonly { id: string; name: string }[]): string =>
  projects.map(({ id, name }) => name || id).join(", ")

const validated = (state: State, said: string, params: Record<string, string> = {}) =>
  check("settings.validation", state, "Validation", said, { params })

/** How far work goes on its own once validated: conflicts resolved, review skipped. */
export function validationChecks({ config: { runner }, settings }: Pick<Asked, "config" | "settings">): HealthCheck[] {
  const found: HealthCheck[] = []
  if (runner.rebase && runner.resolve_conflicts) {
    const excepted = trim(runner.resolve_conflicts_except)
    const said = excepted
      ? "A validated merge that conflicts is resolved by {{model}}, except on {{excepted}}."
      : "A validated merge that conflicts is resolved by {{model}}."
    found.push(validated("ok", said, { model: runner.resolve_model || "the ticket’s own model", excepted }))
  } else {
    const setting = runner.rebase ? "runner.resolve_conflicts" : "runner.rebase"
    found.push(validated("warn", "{{setting}} is off: a validated merge that conflicts blocks its ticket.", { setting }))
  }
  // Not a problem, since it is a choice — but the one setting that lets work leave the machine
  // for good without anybody having read it, so it is said.
  const forced = KINDS.filter((kind) => forcesValidation(runner, kind))
  if (forced.length > 0) {
    const said =
      "Force validated: {{kinds}}. Merged or published as soon as the session succeeds, without waiting for review."
    found.push(validated("warn", said, { kinds: forced.join(", ") }))
  }
  if (forced.includes("code") && !(runner.push && runner.open_pull_request)) {
    found.push(validated("warn", "runner.force_validated_code is on, but no pull request is opened to merge."))
  }
  // The projects that decide for themselves, in either direction.
  const owning = settings.owningValidation()
  if (owning.length > 0) {
    found.push(validated("ok", "An automatic validation of their own, over the lines above: {{names}}.", { names: named(owning) }))
  }
  const preparing = settings.owningSetup()
  if (preparing.length === 0) return found
  const setup =
    "A setup command runs in each fresh worktree before the session ({{minutes}} minutes at most): {{names}}."
  const params = { minutes: String(runner.setup_timeout_minutes), names: named(preparing) }
  return [...found, check("settings.setup", "ok", "Worktree setup", setup, { params })]
}

/** Whether a branch is read against its ticket before its push. */
export function selfReviewCheck({ review_model, self_review }: Pick<Config["runner"], "review_model" | "self_review">): HealthCheck {
  if (!self_review) {
    const said = "runner.self_review is off: branches are pushed without being read against their ticket."
    return check("settings.self_review", "info", "Self-review", said)
  }
  const said =
    "Each branch is read against its ticket by {{model}} before the push, and its session picked up once on what is blocking."
  const params = { model: review_model || "the ticket’s own model" }
  return check("settings.self_review", "ok", "Self-review", said, { params })
}

/** Whether the sessions sign their commits and pull requests as Claude. */
export function attributionCheck({ attribution }: Pick<Config["claude"], "attribution">): HealthCheck {
  return attribution
    ? check(
        "settings.attribution",
        "info",
        "Signature",
        "claude.attribution is on: commits carry Claude Code’s Co-Authored-By line, and pull requests its « Generated with Claude Code ».",
      )
    : check(
        "settings.attribution",
        "ok",
        "Signature",
        "Sessions sign neither their commits nor their pull requests as Claude, and what slips through is taken out of the pull request.",
      )
}

// -- the vault -----------------------------------------------------------------------------

const vaulted = (state: State, said: string, details?: CheckDetails) => check("settings.vault", state, "Vault", said, details)
const sorted = <T>(held: Readonly<Record<string, T>>) =>
  Object.entries(held).toSorted(([one], [other]) => (one < other ? -1 : 1))

/**
 * The keys each project's Settings tab grants it, and whether they can be read now. Each one
 * is read as a session would, and only said to be there or not: no value, not even its length.
 */
export function grantChecks({ config, masking, providers, settings, vault }: Asked): HealthCheck[] {
  const wrong = [...config.vault.problems]
  const grants: Record<string, Record<string, string>> = {}
  for (const [project, entries] of Object.entries(settings.everyVault())) {
    for (const [variable, item] of Object.entries(entries)) {
      // A key the runner keeps for itself is refused here, as the session would be refused it.
      const why = vaultProblem(variable, item)
      if (why) wrong.push(`${project}: ${why}`)
      else (grants[project] ??= {})[variable] = item
    }
  }
  const found = wrong.map((evidence) => vaulted("error", "A line of [vault] cannot be used as written.", { evidence }))
  if (Object.keys(grants).length === 0) {
    // Ponos's own vault grants its keys itself: see `vaultChecks`.
    if (vault.exists && unlessUnread(true, () => vault.entries().length > 0)) return found
    return [...found, vaulted("info", "No [vault] secret: no project is given a key.")]
  }
  const otherwise = config.vault.provider
  const items = Object.values(grants).flatMap((granted) => Object.values(granted))
  const used = new Set([otherwise, ...items.map((item) => whereIs(item, otherwise).provider)])
  for (const provider of VAULT_PROVIDERS.filter((name) => used.has(name)).toSorted()) {
    const evidence = providers[provider].unavailable()
    const params = { provider }
    found.push(
      evidence
        ? vaulted("error", "The secret provider {{provider}} cannot be asked.", { params, evidence })
        : vaulted("ok", "The secret provider {{provider}} answers.", { params }),
    )
  }
  for (const [project, granted] of sorted(grants)) {
    const { missing, values } = readSecretsOf(granted, otherwise, providers, (value) => masking.remember(value))
    const keys = Object.keys(values).toSorted().join(", ")
    if (keys) found.push(vaulted("ok", "{{project}} is given {{keys}}.", { params: { project, keys } }))
    for (const evidence of missing) {
      found.push(vaulted("error", "{{project}} is not given a key it was granted.", { params: { project }, evidence }))
    }
  }
  return found
}

function modeOf(path: string): number {
  return (statSync(path, { throwIfNoEntry: false })?.mode ?? 0) & 0o777
}

/**
 * Ponos's own vault: its file, where its key is kept, and what is in it — never a value. A key
 * kept as a file is said every time: it is the one way in that a backup of the configuration
 * and the state together takes with it.
 */
export function vaultChecks(vault: Vault): HealthCheck[] {
  const unopened = (evidence: string) => vaulted("error", "The vault of Ponos cannot be opened.", { evidence })
  let entries: ReturnType<Vault["entries"]>
  try {
    entries = vault.entries()
    // Ponos's own secrets need its key as much as an entry does.
    if (entries.length === 0 && vault.ownNames().length === 0) return []
  } catch (error) {
    if (!isVaultFailure(error)) throw error
    return [unopened(reason(error))]
  }
  const found: HealthCheck[] = []
  const problem = vault.problem()
  if (problem) found.push(unopened(problem))
  for (const path of [vault.path, vault.keys.path]) {
    const mode = modeOf(path)
    if ((mode & 0o077) === 0) continue
    found.push(
      vaulted("error", "{{path}} can be read by others.", {
        params: { path, mode: mode.toString(8) },
        steps: ["Make it yours alone: `chmod 600 {{path}}`."],
      }),
    )
  }
  const { source, where } = vault.keys.whereabouts()
  if (source === "file") {
    const said =
      "The vault's key is a file, {{path}}: a backup that holds it and vault.db holds every key."
    found.push(
      vaulted("warn", said, {
        params: { path: where },
        cause: "Neither secret-tool nor PONOS_VAULT_KEY was there when the vault was made.",
        steps: [
          "Keep {{path}} out of the backups of the state directory, or give the key in PONOS_VAULT_KEY instead.",
        ],
      }),
    )
  } else if (source) {
    found.push(vaulted("ok", "The vault's key is kept apart from it: {{where}}.", { params: { where } }))
  }
  const { past, soon } = vault.expiring()
  if (past.length > 0) {
    found.push(
      vaulted("error", "Past their expiry date in the vault: {{names}}.", {
        params: { names: past.join(", ") },
        steps: ["Replace the value in Context → Vault, or revoke the entry."],
      }),
    )
  }
  if (soon.length > 0) {
    const params = { names: soon.join(", "), days: String(EXPIRING_DAYS) }
    found.push(vaulted("warn", "Expiring within {{days}} days in the vault: {{names}}.", { params }))
  }
  const alone = entries.filter(({ projects }) => projects.length === 0).map(({ name }) => name)
  if (alone.length > 0) {
    const confirm = "Give {{missing}} to the sessions of every project, those added later too?"
    found.push(
      vaulted("warn", "Granted to no project, so given to no session: {{names}}.", {
        params: { names: alone.join(", ") },
        steps: ["Choose its projects in Context → Vault."],
        // Never made for them: the entries named here, once confirmed.
        fix: fix("vault_every_project", "Allow for every project", confirm, alone, alone.join(",")),
      }),
    )
  }
  if (found.some(({ state }) => state !== "ok")) return found
  const params = { count: String(entries.length) }
  return [...found, vaulted("ok", "The vault of Ponos holds {{count}} entries.", { params })]
}

// -- the console ------------------------------------------------------------------------------

/** How the console is opened, what reaches it, and what a message there can carry. */
export function consoleChecks(
  { openrouter, web }: Pick<Config, "openrouter" | "web">,
  used: { files: number; bytes: number },
): HealthCheck[] {
  const params = { address: `http://${web.host}:${web.port}` }
  const console = (state: State, said: string, details: CheckDetails = { params }) =>
    check("settings.console", state, "Console", said, details)
  const found: HealthCheck[] = []
  if (web.email && web.password) {
    const said = "{{address}} is opened by signing in as {{email}}; the token keeps working for a script."
    found.push(console("ok", said, { params: { ...params, email: web.email } }))
  } else {
    found.push(console("ok", "{{address}} is opened with its token (`ponos service run --print-token`)."))
    // The sign-in is dormant until both are set: said here rather than left to be guessed from
    // a login page that does not appear.
    if (web.email || web.password) {
      const half = "Half a sign-in: web.email without web.password, or the other way round, is not a way in."
      found.push(console("warn", half, { steps: ["Set both web.email and web.password, or neither."] }))
    }
    found.push(console("info", "web.email and web.password, the two, to sign in instead.", {}))
  }
  // An entry left out counts whatever it meant to trust as one address, without a word.
  for (const entry of web.trusted_proxies.filter((one) => network(one) === null)) {
    const said = "web.trusted_proxies: {{entry}} is neither an address nor a network, and is left out."
    const steps = ["Write an address (10.0.1.5) or a network (10.0.1.0/24)."]
    found.push(console("warn", said, { params: { entry }, steps }))
  }
  // Kept for good: nothing else would tell somebody why the state directory grows.
  const kept = { count: String(used.files), size: megabytes(used.bytes), limit: String(web.library_max_mb) }
  return [
    ...found,
    connectorCheck(web.url, params),
    check("settings.attachments", "ok", "Attachments", "Up to {{size}} MB a file, kept {{days}} days.", {
      params: { size: String(web.attachment_max_mb), days: String(web.attachment_days) },
    }),
    check("settings.library", "ok", "Library", "{{count}} file(s), {{size}} kept; up to {{limit}} MB a file.", { params: kept }),
    openrouter.key
      ? check("settings.dictation", "ok", "Dictation", "Transcribed by {{model}}.", {
          params: { model: openrouter.transcription_model },
        })
      : check("settings.dictation", "info", "Dictation", "Off: it is transcribed by OpenRouter (openrouter.key)."),
    ...chatChecks(web.chat_model, openrouter.key !== ""),
  ]
}

/** The connector claude.ai reaches has to be HTTPS; Claude Code on this machine takes the loopback one. */
function connectorCheck(address: string, params: { address: string }): HealthCheck {
  const title = "MCP connector"
  if (!address) {
    const said = "{{address}}/mcp for Claude Code here; web.url for claude.ai."
    return check("settings.mcp", "info", title, said, { params })
  }
  const both = { params: { ...params, public: address } }
  return address.startsWith("https://")
    ? check("settings.mcp", "ok", title, "{{public}}/mcp for claude.ai; {{address}}/mcp for Claude Code here.", both)
    : check(
        "settings.mcp",
        "warn",
        title,
        "web.url is {{public}}: claude.ai only adds a connector at an https:// address.",
        both,
      )
}

function chatChecks(model: string, routed: boolean): HealthCheck[] {
  const chat = (state: State, said: string) => [check("settings.chat", state, "Console sessions", said, { params: { model } })]
  if (model.includes("/") && !routed) {
    return chat("warn", "web.chat_model = {{model}} is an OpenRouter model, and openrouter.key is empty.")
  }
  if (model) return chat("ok", "New console sessions start on {{model}}.")
  return routed ? chat("ok", "Claude models, and every OpenRouter model.") : []
}

// -- the ideas ----------------------------------------------------------------------------------

const scheduled = (state: State, said: string, details?: CheckDetails) =>
  check("settings.ideas", state, "Ideas schedule", said, details)

/** Finding ideas on a schedule: that it can fire, and that it has projects to fire on. */
export function ideasChecks(runner: Config["runner"], now = new Date()): HealthCheck[] {
  const schedule = runner.ideas_schedule
  if (schedule === "off") return [scheduled("info", "runner.ideas_schedule = off: ideas are found when asked.")]
  const evidence = scheduleProblem(runner)
  if (evidence) {
    return [scheduled("error", "runner.ideas_schedule = {{schedule}} never fires.", { params: { schedule }, evidence })]
  }
  const next = nextPass(runner, now)
  const found = [
    next
      ? scheduled("ok", "Ideas are found on a schedule ({{schedule}}), next pass on {{when}}.", {
          params: { schedule, when: minuteOf(next) },
        })
      : scheduled("ok", "Ideas are found on a schedule ({{schedule}}), with no pass to come.", { params: { schedule } }),
  ]
  if (runner.ideas_scope === "selected" && !trim(runner.ideas_projects) && !runner.ideas_workspace) {
    found.push(scheduled("warn", "runner.ideas_scope = selected names no project: only a project's own switch counts."))
  }
  if (runner.ideas_budget_usd) {
    found.push(scheduled("info", "A pass spends ${{budget}} at the most.", { params: { budget: cents(runner.ideas_budget_usd) } }))
  }
  return found
}
