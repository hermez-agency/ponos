/**
 * What the runner goes by: the settings, and the value each has when nobody says —
 * the dataclasses of `config.py`.
 *
 * Some thirty of them are keys of `config.toml` (`schema.ts` says which); the others
 * were, and became constants because nobody changed them. They stay here, one by
 * one, for the code to read by name. The names are the file's, snake case included:
 * a setting has one spelling, in the file, in the console's API and in the code.
 */

import { type Kind, KINDS, type Validated, VALIDATED } from "../board.ts"
import { allowedModel, type Grid, LEVELS } from "../models.ts"
import { type Shift, type Subtype, subtype, SUBTYPES, subtypeShift } from "../subtypes.ts"
import { casefold, trim, trimEnd } from "../text.ts"

export const RUNNER = {
  interval_seconds: 1800,
  max_concurrent: 2,
  /**
   * How many of those places one project may hold: pull requests of one
   * repository written side by side touch the same files, and each one that
   * lands makes the others conflict. See runner.py.
   */
  max_concurrent_per_project: 2,
  timeout_minutes: 30,
  /**
   * A session killed from outside (SIGKILL, SIGTERM) is carried on once, after
   * this many seconds and only if the network answers. See resources.py.
   */
  relaunch_delay_seconds: 15,
  /**
   * No session is started while less memory than this is available, in MB;
   * zero turns the guard off. Eight sessions with `tsc` and a test suite each
   * is how the kernel ends up killing one of them.
   */
  min_free_memory_mb: 2048,
  /**
   * No session is started while the load over the last minute is above this
   * many times the cores: a saturated machine stretches every session already
   * running, and its tests time out. Zero turns the guard off.
   */
  max_load_per_core: 1.5,
  /**
   * How many workers the tests of one session may take — Vitest, Playwright,
   * pytest-xdist, Jest — exported to its environment and said in its prompt.
   * Zero is its part of the cores: `nproc // max_concurrent`, one at least.
   * See resources.share.
   */
  session_workers: 0,
  /**
   * Same guard for the disk the state directory is on, in MB: below it, a
   * tidy runs before anything is started, and if that does not bring it back
   * the ticket stays in Ready. A full disk fails every ticket at once. See
   * cleanup.py; zero turns the guard off.
   */
  min_free_disk_mb: 5120,
  /**
   * What to do when the subscription's quota is spent: wait for the window to
   * roll over rather than fail every ticket it touches. Off is the old
   * behaviour — an exhausted quota is reported as the session failure it looks
   * like. See credits.py.
   */
  wait_for_credits: true,
  /**
   * A session that ends on the network or the API being away (EAI_AGAIN, an
   * overloaded API…) is put back in line after 5, 15 then 45 minutes, this
   * many times at most; then it stops on the real cause. Zero fails at once.
   */
  network_retries: 3,
  /**
   * How much of the window to leave alone, as a percentage. The runner starts
   * nothing new past `100 - this`, so there is still a subscription left to
   * open a terminal with — a runner that spends the last of it is a runner you
   * end up turning off. Capped at 50: past that it is not a reserve, it is a
   * decision to halve the machine.
   */
  credit_reserve_percent: 5,
  model: "",
  /**
   * The language the runner writes its reports in, and the one it asks a
   * session to answer in. Empty is English, and it is more than that: a file
   * that says nothing leaves each session with the rule its prompt already
   * carries — answer in the language you were written to. See voice.py.
   */
  language: "",
  /**
   * The language the console opens in — and the one the pages it serves before
   * you are in are written in. Empty follows `language`; both empty leave the
   * browser to say, as it always did. See `interface_language`.
   */
  app_language: "",
  permission_mode: "bypassPermissions",
  branch_prefix: "ticket/",
  base_branch: "",
  fetch: true,
  push: true,
  open_pull_request: true,
  /**
   * Replay the ticket's branch on top of its base before the pull request is
   * opened, and again when a validated merge is refused for being behind. A
   * board that sends ten tickets at one repository is a base branch that moves
   * under every one of them: without this, the first merge makes the nine
   * others conflict. See execution.py and delivery.py.
   */
  rebase: true,
  /**
   * Skip the review, one type of ticket at a time: what moving a ticket to
   * validated would set off is done as soon as its session has succeeded —
   * the pull request merged, the publication sent — and the ticket goes to
   * done. Off, all four, which is the board as it always was: nothing leaves
   * this machine for good without somebody having read it. A session that
   * did not succeed is never validated, whatever these say. Writing and
   * external action already end in done, with nothing waiting to be
   * validated — see delivery.py.
   */
  force_validated_code: false,
  force_validated_writing: false,
  force_validated_external: false,
  force_validated_publication: false,
  /**
   * How a validated pull request is merged. `gh` has to be told which of the
   * three it is, and the runner will not pick for you at the last moment: a
   * board that squashes wants every ticket squashed.
   */
  merge_method: "squash",
  /**
   * A validated merge that conflicts: replayed all the same, the conflicts
   * resolved by a session, checked, pushed with a lease and merged — see
   * delivery.py. Off, or for a project named in `resolve_conflicts_except`
   * (comma-separated), a conflict blocks the ticket as it always did.
   */
  resolve_conflicts: true,
  resolve_conflicts_except: "",
  /** The model that resolves. Empty: the ticket's own, as its session had it. */
  resolve_model: "",
  /**
   * How long a resolved pull request's CI is waited for before the merge is
   * asked. Zero does not wait: GitHub still refuses a merge a required check
   * has not passed.
   */
  checks_timeout_minutes: 20,
  /**
   * Run the project's CI on this machine before the pull request is opened,
   * in Docker — a red CI found here is fixed by the same session, rather than
   * by another one once GitHub has said it. Off, nothing changes; a project
   * may say otherwise for itself. See local_ci.py.
   */
  local_ci: false,
  /**
   * How many times the CI is run before the ticket is blocked on it — the
   * first run included, every other one after the session has fixed it.
   */
  local_ci_attempts: 3,
  /**
   * How many local CIs this machine runs at once, whatever the number of
   * tickets in flight: each one is a set of containers.
   */
  local_ci_concurrent: 1,
  /**
   * Before the push, a short session reads the branch's diff against the
   * ticket — its done criterion first — in plan mode, and the ticket's own
   * session is picked up once on what it finds blocking. The pull request
   * opens whatever it says. A project may say otherwise for itself. See review.py.
   */
  self_review: true,
  /** The model that reads. Empty: the ticket's own. */
  review_model: "sonnet",
  /**
   * How long a project's setup command may run in a fresh worktree, before
   * the session starts. Past it the command is killed and the ticket blocked.
   * See worktree_setup.py.
   */
  setup_timeout_minutes: 10,
  keep_worktree_on_failure: true,
  attach_sessions: true,
  session_host: "",
  notify: true,
  /** The steps of a running session, written into its ticket as they happen. */
  progress: true,
  progress_interval_seconds: 10,
  /**
   * Answering in the comments: a ticket as somewhere to talk, not only
   * somewhere to ask. See conversation.py for what wakes an answer.
   */
  reply: true,
  /**
   * The reviews and the line comments of GitHub on a ticket's pull request, as
   * work: a « Changes requested », or a comment that opens on the mention,
   * puts the ticket back in ready. See reviews.py.
   */
  pr_review_comments: true,
  pr_review_mention: "@ponos",
  reply_timeout_minutes: 10,
  /**
   * The most answers one ticket gets over 24 sliding hours; past it, the
   * runner stops answering there until somebody lifts it. Zero: no cap.
   */
  reply_max_per_day: 30,
  /**
   * `plan` is the guardrail, not the prompt: a conversation that quietly
   * edited a repository is the one thing nobody would expect of it.
   */
  reply_permission_mode: "plan",
  /**
   * The « On » column: a prompt run at every change of a ticket's status — see
   * transitions.py. The board is read at most this often, the prompt may spend
   * `budget.on_usd` per execution, and a ticket born of an execution may
   * itself run its prompt only `on_max_depth` generations down.
   */
  on: true,
  on_interval_seconds: 30,
  on_max_depth: 3,
  on_timeout_minutes: 10,
  /** Empty: the mode tickets run under, since the prompt is there to act. */
  on_permission_mode: "",
  /**
   * Looking again at what is blocked, and moving back to ready what no longer
   * is — see unblocking.py. Off by default: it spends a session per ticket.
   */
  unblock: false,
  unblock_interval_seconds: 21_600,
  /**
   * What comes back on its own: the Schedules database, read in the same pass
   * that reads the board. One line to turn every schedule off at once, without
   * unticking a single row — see schedules.py.
   */
  schedule: true,
  auto_update: true,
  /**
   * What an update follows. "release": the newest `X.Y.Z` tag, and nothing
   * in between — a commit pushed to `main` is not yet something every
   * installation runs. "next": the micro-versions too, `X.Y.Z-next.N`, one
   * for each commit of `main` whose CI is green. "main": every commit of the
   * branch installed from, as soon as it lands and whatever its CI says.
   */
  update_channel: "release",
  update_interval_seconds: 3600,
  log_retention_days: 14,
  /**
   * The most `logs/` may hold, in megabytes, service journal included: past
   * it the oldest session logs go, down to 90 % of it — see rotation.py.
   */
  log_max_mb: 4096,
  /**
   * Once a day, the worktrees and scratch directories of tickets done for
   * `log_retention_days` go too — see cleanup.py.
   */
  clean_done_worktrees: true,
  /**
   * A worktree nobody has touched for this many days goes too, whatever its
   * ticket's status — unless the ticket is in progress, or the worktree holds
   * changes or commits that are nowhere else. Zero turns it off.
   */
  stale_worktree_days: 30,
  /**
   * Each session works with a TMPDIR of its own, under `cache_dir()/tmp`,
   * removed when it ends. What is still there after this many hours (a
   * session killed, a crash) goes in the daily tidy, and so does what the
   * sessions and the tests of old left in `~/.cache/tmp*` and `~/tmp*` once
   * untouched for two. 0 turns it off.
   */
  tmp_retention_hours: 24,
  /**
   * Also once a day: `docker image prune -a`, `docker builder prune` and
   * `docker volume prune` — what no container, running or stopped, refers to.
   */
  docker_prune: true,
  /**
   * Paths left out of every worktree (a sparse checkout), for the big media
   * files a ticket almost never touches. A ticket that needs one runs
   * `git sparse-checkout disable`. Empty checks everything out.
   */
  worktree_exclude: "",
  dry_run: false,
  prompt_file: "",
  document_prompt_file: "",
  delivery_prompt_file: "",
  /**
   * Telling a ticket's type when nobody wrote it: a short session, on the
   * lightest model, before anything runs — see kinds.py. Off, a ticket with no
   * Type is run the way the runner always ran it, by what its project holds.
   */
  classify: true,
  classify_model: "haiku",
  /**
   * The least confidence a guess is acted on with. Below it, the ticket is
   * blocked with the question rather than run on a guess.
   */
  classify_confidence: "medium",
  /**
   * Finding ideas — ten per batch, in one short session — see ideas.py. A
   * light model is enough to propose; it is the person swiping who chooses.
   */
  ideas_model: "haiku",
  /**
   * Finding them without being asked — see idea_schedule.py. Off, only the
   * button does; the rest of the keys say when, for which projects, and how
   * much a pass may do and spend.
   */
  ideas_schedule: "off",
  ideas_at: "09:00",
  ideas_day: "Monday",
  ideas_every_hours: 6,
  ideas_cron: "",
  ideas_scope: "all",
  ideas_projects: "",
  ideas_workspace: false,
  ideas_per_batch: 10,
  ideas_skip_above: 20,
  ideas_budget_usd: 0.0,
  ideas_notify: false,
  /**
   * Choosing the model of a ticket whose Model is empty, by rules read off the
   * ticket — its type, its size, its words, its priority — rather than giving
   * every one `model`. See models.py. Off, `model` for all of them, as before.
   * A Model written on the ticket, or on its agent, is always taken as written.
   */
  auto_model: true,
  /** Which model answers each of the four levels… */
  auto_model_light: "haiku",
  auto_model_standard: "sonnet",
  auto_model_heavy: "opus",
  auto_model_heaviest: "opus",
  /** …and the level each type starts from, before its size and its words move it. */
  auto_model_code: "standard",
  auto_model_writing: "light",
  auto_model_external: "standard",
  auto_model_publication: "standard",
  /**
   * An investigation reads a lot and concludes in tickets other sessions will
   * follow to the letter: it starts where the hard work does.
   */
  auto_model_diagnostic: "heavy",
  /**
   * …and how a code ticket's sub-type moves that start: `lower`, `same` or
   * `higher`, by sub-type — see subtypes.py. A sub-type the file says nothing
   * about moves it by the table's own default.
   */
  auto_model_subtypes: {} as Readonly<Record<string, string>>,
  /** A ticket chosen for and failed comes back one level up, once. */
  auto_model_escalate: true,
}

export type Runner = typeof RUNNER & {
  /** Where the projects' clones are looked for: `~/workspace` unless the file says. */
  workspace_root: string
}

/** The levels and the types' starting points, as `models.ts` reads them. */
export function modelGrid(runner: Runner): Grid {
  return {
    models: Object.fromEntries(
      LEVELS.map((level) => [level, allowedModel(runner[`auto_model_${level}`])]),
    ),
    starts: Object.fromEntries(KINDS.map((kind) => [kind, runner[`auto_model_${kind}`]])),
    shifts: Object.fromEntries(
      SUBTYPES.map((key) => [key, subtypeShift(key, runner.auto_model_subtypes)]),
    ),
  }
}

/** How the runner has a sub-type move the start: `lower`, `same` or `higher`. */
export function subtypeShiftName(runner: Runner, key: Subtype): string {
  return runner.auto_model_subtypes[key] || (subtype(key)?.shift ?? ("same" satisfies Shift))
}

/**
 * The language the console opens in, as the file says it — or nothing: `app_language`,
 * else the reports' own. Empty when neither says anything, and the console then asks
 * the browser. Read down to a language by `understood`.
 */
export function interfaceLanguage(runner: Runner): string {
  return runner.app_language || runner.language
}

/** Is a ticket of that type validated without waiting for anybody? */
export function forcesValidation(runner: Runner, kind: Kind | ""): boolean {
  const known = VALIDATED.find((one) => one === kind)
  return known !== undefined && runner[`force_validated_${known satisfies Validated}`]
}

/** Is a conflict on that project's pull requests resolved by a session? */
export function resolvesConflicts(runner: Runner, project: string): boolean {
  const leftAlone = runner.resolve_conflicts_except.split(",").map((name) => casefold(trim(name)))
  return runner.resolve_conflicts && !leftAlone.includes(casefold(trim(project)))
}

export const IDEAS_SCHEDULES = ["off", "every_4h", "daily", "weekly", "hours", "cron"] as const
export const IDEAS_SCOPES = ["all", "selected"] as const
export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const

/** What an installation may follow when it updates itself. */
export const UPDATE_CHANNELS = ["release", "next", "main"] as const

/**
 * What `gh pr merge` accepts, and the whole of it: a typo here would only be
 * discovered by GitHub refusing the one merge you were watching.
 */
export const MERGE_METHODS = ["squash", "merge", "rebase"] as const

/**
 * The most of the subscription a reserve may hold back, in percent: anything past
 * half describes a runner you meant to switch off instead.
 */
export const MOST_RESERVED = 50

/**
 * The three moments worth a message. `blocked` is the one that matters: the only one
 * that expects something back from you.
 */
export const EVENTS = ["blocked", "failed", "done"] as const

/** How often the digest goes out. */
export const DIGESTS = ["off", "daily", "weekly"] as const

/**
 * Where the runner reaches you, and whether it listens for an answer. A channel exists
 * only if its two values are filled in.
 */
export interface Notify {
  desktop: boolean
  replies: boolean
  events: readonly string[]
  digest: string
  digest_day: string
  digest_hour: number
  /** The keys the file writes, and only those, with the bot's token. */
  telegram: Readonly<Record<string, string>>
  slack: Readonly<Record<string, string>>
}
export const NOTIFY: Notify = {
  desktop: true,
  replies: true,
  events: EVENTS,
  digest: "off",
  digest_day: "monday",
  digest_hour: 9,
  telegram: {},
  slack: {},
}

/** Is there anywhere to write to besides this machine's screen? */
export function reachesAway({ telegram, slack }: Notify): boolean {
  return Boolean(
    (telegram["token"] && telegram["chat"]) || (slack["token"] && slack["channel"]),
  )
}

/**
 * The console. Loopback by default, and that is not a placeholder: behind this port
 * sits a runner that starts sessions with `bypassPermissions`, so the port is
 * arbitrary code execution on this machine, and anything reachable from elsewhere has
 * to be a decision somebody took on purpose.
 */
export interface Web {
  host: string
  port: number
  token: string
  /** The address it is reached at from elsewhere, for the links; "": read from each request. */
  url: string
  /** Who may say, in `X-Forwarded-For`, whom it relays: addresses or networks. */
  trusted_proxies: readonly string[]
  email: string
  password: string
  poll_seconds: number
  /** Shorter than a ticket's: somebody is sitting in front of it. */
  chat_timeout_minutes: number
  /** How many conversations may be answering at once: past this, a message waits. */
  chat_max_turns: number
  chat_model: string
  /** A file is refused past this size rather than read and then regretted. */
  attachment_max_mb: number
  library_max_mb: number
  /** Whether the console's assistant may put a ticket in Ready. Off: it waits as a draft. */
  assistant_launches: boolean
  attachment_days: number
  send_after_transcription: boolean
}
export const WEB: Web = {
  host: "127.0.0.1",
  port: 8787,
  token: "",
  url: "",
  trusted_proxies: ["127.0.0.1", "::1"],
  email: "",
  password: "",
  poll_seconds: 15,
  chat_timeout_minutes: 20,
  chat_max_turns: 3,
  chat_model: "",
  attachment_max_mb: 25,
  library_max_mb: 50,
  assistant_launches: true,
  attachment_days: 7,
  send_after_transcription: false,
}

/** One key, and every model behind it. Empty: Claude Code talks to Anthropic as it always did. */
export interface OpenRouter {
  key: string
  base_url: string
  /** Whether the sessions themselves run on it: exactly when it is the provider chosen. */
  route_sessions: boolean
  transcription_model: string
}
export const OPENROUTER: OpenRouter = {
  key: "",
  base_url: "https://openrouter.ai/api/v1",
  route_sessions: false,
  transcription_model: "openai/whisper-1",
}

/** The browser external tickets use: Ponos's own, or Claude in Chrome. */
export const BROWSERS = ["ponos", "chrome"] as const
export interface Browser {
  default: (typeof BROWSERS)[number]
  headless: boolean
}
export const BROWSER: Browser = { default: "ponos", headless: true }

/** A browser profile sessions may be given: its folder, and who it is signed in as. */
export interface BrowserProfile {
  name: string
  folder: string
  /** Said to every session given the profile: choosing a server is choosing who acts. */
  identity: string
}
export interface Browsers {
  /** Playwright MCP as this machine starts it. */
  command: string
  profiles: Readonly<Record<string, BrowserProfile>>
}
export const PLAYWRIGHT_MCP = "playwright-mcp"

/** The desktop's applications the sessions may drive. Off unless `enabled`. */
export interface Computer {
  enabled: boolean
  /** Whether tickets have it too, and not the console's conversations alone. */
  tickets: boolean
  command: string
  /** Read through their accessibility tree alone. */
  background: readonly string[]
  /** Read also by pixels and keyboard. */
  foreground: readonly string[]
}
export const COMPUTER: Computer = {
  enabled: false,
  tickets: false,
  command: "cua-driver",
  background: [],
  foreground: [],
}

/** The console's Machine page: the desktop and a shell. */
export interface Machine {
  /** The VNC server its desktop is relayed to, `host:port`. */
  desktop: string
  /** The addresses its two doors open to, besides this machine's and the tailnet's. */
  networks: readonly string[]
  /** The secret of a TOTP code asked before either opens. */
  second_factor: string
  unblock_minutes: number
}
export const MACHINE: Machine = { desktop: "", networks: [], second_factor: "", unblock_minutes: 15 }

/** Which of the two wins on GitHub: the App, or a personal access token. */
export const GITHUB_MODES = ["app", "token"] as const
export interface GithubAccess {
  mode: string
  token: string
  /** Where a vault keeps the token instead: `pass:ponos/github`. */
  token_item: string
}

/** Who answers a session: Claude Code signed in as you, an Anthropic key, or OpenRouter's. */
export const PROVIDERS = ["cli", "api_key", "openrouter"] as const
export interface Claude {
  /** "" is a file that never chose: the CLI's own sign-in. */
  provider: string
  api_key: string
  /** Whether the sessions sign their commits and pull requests as Claude. */
  attribution: boolean
}
export const CLAUDE: Claude = { provider: "", api_key: "", attribution: false }

/** The provider in use: the one the file names, else the one it behaved as. */
export function providerOf({ claude, openrouter }: Pick<Config, "claude" | "openrouter">): (typeof PROVIDERS)[number] {
  if (claude.provider) return claude.provider as (typeof PROVIDERS)[number]
  return openrouter.key && openrouter.route_sessions ? "openrouter" : "cli"
}

/**
 * The provider in use when it is a key that is there, "" otherwise: what a `cli` nobody signed
 * in to must not take the place of, or every ticket stops.
 */
export function standingProvider(choice: Pick<Config, "claude" | "openrouter">): "" | "api_key" | "openrouter" {
  const provider = providerOf(choice)
  if (provider === "openrouter" && choice.openrouter.key) return provider
  return provider === "api_key" && choice.claude.api_key ? provider : ""
}

/** The key that could answer while the CLI is signed out, "" for none. Offered, never taken: it changes who is billed. */
export function spareProvider(choice: Pick<Config, "claude" | "openrouter">): "" | "api_key" | "openrouter" {
  if (providerOf(choice) !== "cli") return ""
  if (choice.openrouter.key) return "openrouter"
  return choice.claude.api_key ? "api_key" : ""
}

/** How many times a red pull request is put back in ready to be repaired; past it, it asks. */
export interface Review {
  ci_retries: number
}
export const REVIEW: Review = { ci_retries: 5 }

/**
 * What the runner agrees to spend, in dollars; zero is no limit. `daily_usd` is read
 * before a session is started, `per_ticket_usd` is handed to the session itself. The
 * « On » prompt alone has a limit by default: it acts on a change nobody was watching.
 */
export interface Budget {
  daily_usd: number
  per_ticket_usd: number
  on_usd: number
}
export const BUDGET: Budget = { daily_usd: 0, per_ticket_usd: 0, on_usd: 1 }

/**
 * What a session may do alone, and what it must ask first. Written as sentences,
 * because a model reads them as such. A list written empty is a real answer, and not
 * the same as a list the file does not carry.
 */
export interface Permissions {
  allowed: readonly string[]
  ask: readonly string[]
}
export const PERMISSIONS: Permissions = {
  allowed: [
    "taguer et publier une release d'un dépôt du projet, après fusion sur main",
    "cloner un dépôt du propriétaire GitHub du projet, ou d'un propriétaire que [github] nomme, manquant dans le workspace et lui créer un projet Ponos",
    "relancer une CI",
    "fusionner une PR validée",
  ],
  ask: [
    "publier sur un registre public (npm, PyPI…)",
    "ouvrir une PR ou une issue sur un dépôt tiers",
    "toute action qui envoie un e-mail ou un message à quelqu'un d'autre que l'utilisateur",
    "supprimer des données de production",
    "modifier un DNS",
    "toute dépense",
  ],
}

/** What no session may do, checked before each tool: the file says what it adds. */
export interface Guards {
  read_only: readonly string[]
  forbidden: readonly string[]
  commands: readonly string[]
  /** The git actions, forbidden otherwise, that this allows. */
  allow_git: readonly string[]
}

/** Where a project's keys are read; which ones it is given is its own, in `ponos.db`. */
export const VAULT_PROVIDERS = ["env", "keyring", "pass", "bitwarden", "ponos"] as const
export interface Vault {
  provider: string
  /** What the file asked for and cannot have, for `ponos doctor` to say. */
  problems: readonly string[]
}

/** The extras each version's environment is built with. */
export interface Install {
  extras: readonly string[]
}

export interface Config {
  runner: Runner
  path: string
  web: Web
  notify: Notify
  openrouter: OpenRouter
  browser: Browser
  browsers: Browsers
  machine: Machine
  computer: Computer
  claude: Claude
  budget: Budget
  review: Review
  permissions: Permissions
  guards: Guards
  vault: Vault
  install: Install
  /** Which of your GitHub accounts each owner is worked under. */
  github: Readonly<Record<string, string>>
  github_access: GithubAccess
  /** The secrets the file still holds, as `table.key`: ignored, and said so. */
  exposed: readonly string[]
}

/** Where the console is reached, for the links Ponos writes: `web.url`, else this machine's. */
export function consoleUrl(config: Pick<Config, "web">): string {
  return config.web.url ? trimEnd(config.web.url, "/") : localConsole(config)
}

/** Where it is reached from this machine, whatever address it is served under outside. */
export function localConsole({ web }: Pick<Config, "web">): string {
  const host = ["", "0.0.0.0", "::"].includes(web.host) ? "127.0.0.1" : web.host
  return `http://${host.includes(":") ? `[${host}]` : host}:${web.port}`
}
