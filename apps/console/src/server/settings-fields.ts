/**
 * Every setting the console offers, as `web/settings.py` words them: its label, its sentence
 * of help, its type. Six pages rather than one per table of the file — the file is organised
 * the way the loader reads it, a page the way somebody looks for a setting.
 *
 * The label and the help are the French page's keys too (`settings-french.ts`): a word
 * changed here is changed there.
 */

import {
  DIGESTS,
  EVENTS,
  GITHUB_MODES,
  IDEAS_SCHEDULES,
  IDEAS_SCOPES,
  MERGE_METHODS,
  PROVIDERS,
  UPDATE_CHANNELS,
  WEEKDAYS,
} from "@ponos/core/agent"

/** One key of one table, and what it takes to draw it. */
export interface SettingField {
  table: string
  key: string
  kind: "text" | "secret" | "path" | "bool" | "int" | "choice" | "events" | "lines"
  label: string
  help?: string
  choices?: readonly string[]
  /** The words a choice is shown in; the file keeps the choice itself. */
  options?: Readonly<Record<string, string>>
  minimum?: number
  /** None: a timeout or an interval is bounded by what somebody meant. */
  maximum?: number
  /** What has to happen for a change to count, when saving it is not enough. */
  after?: string
  /** What a number counts, drawn beside its box. */
  unit?: string
  /** What an empty box says when the runner has no default to show. */
  placeholder?: string
  /** A variable of the environment that wins over the file. */
  environment?: string
  /** A cell of the model table rather than a line of its own, and the word that heads it. */
  grid?: string
  short?: string
  /** What this machine must have for the switch to be turned on. */
  needs?: "docker"
  /** Folded until asked for. */
  advanced?: true
}

/** One card: a few keys that answer the same question. */
export interface SettingSection {
  key: string
  group: string
  title: string
  blurb: string
  fields: readonly SettingField[]
  /** The table that is no list of known keys but rows somebody adds: `[github]`. */
  pairs?: "github"
  layout?: string
}

/** One page, and the question it answers. */
export interface SettingGroup {
  key: string
  title: string
  blurb: string
}

export const GROUPS: readonly SettingGroup[] = [
  {
    key: "general",
    title: "General",
    blurb: "The runner itself: its languages, its updates, this console, and the room it takes.",
  },
  {
    key: "execution",
    title: "Execution",
    blurb: "How tickets are picked up, what a session may do, and when your review is skipped.",
  },
  {
    key: "models",
    title: "Models and costs",
    blurb: "Who answers the sessions, which model works each ticket, and how much may be spent.",
  },
  {
    key: "code",
    title: "Code and repositories",
    blurb: "What a Code ticket turns into: a branch, a pull request, and the merge once you validate it.",
  },
  {
    key: "communication",
    title: "Communication",
    blurb: "How the runner reaches you, what a ticket shows while it runs, and its answers in comments.",
  },
]

export const SECTIONS: readonly SettingSection[] = [
  {
    key: "languages",
    group: "general",
    title: "Languages",
    blurb: "What the runner writes in, and what this console opens in: the language picked in a browser comes first, the default is for every browser that has not picked one.",
    fields: [
      {
        table: "runner",
        key: "app_language",
        kind: "choice",
        label: "Language of the console, by default for all",
        help: "The language the console opens in on every browser that has not picked its own above. Not set: the language of the reports, or else the browser's.",
        choices: ["en", "fr"],
        options: { en: "English", fr: "French" },
      },
      {
        table: "runner",
        key: "language",
        kind: "choice",
        label: "Language of the reports",
        help: "What the runner writes on tickets and sends to your phone, and the language sessions are asked to answer in. Not set: reports in English, and each session answers in the ticket's language.",
        choices: ["en", "fr"],
        options: { en: "English", fr: "French" },
      },
    ],
  },
  {
    key: "update",
    group: "general",
    title: "Updates",
    blurb: "The runner can update itself between two checks of the board.",
    fields: [
      {
        table: "runner",
        key: "auto_update",
        kind: "bool",
        label: "Update automatically",
        help: "Installs the newest version as soon as there is one.",
      },
      {
        table: "runner",
        key: "update_channel",
        kind: "choice",
        label: "Follow",
        help: "Stable versions are decided by hand. Micro-versions bring each change once its tests have passed, and the stable versions too. The branch is for working on Ponos: it installs every commit without looking at its tests. An update never goes back to an older version.",
        choices: UPDATE_CHANNELS,
        options: {
          release: "Stable versions (2.1.0)",
          next: "Micro-versions (2.1.1-next.3)",
          main: "Every commit of the branch, tested or not",
        },
      },
    ],
  },
  {
    key: "web",
    group: "general",
    title: "Web console access",
    blurb: "The server behind this page. It can run code on this machine as you, so it only listens to this machine unless you set a token or a sign-in.",
    fields: [
      {
        table: "web",
        key: "host",
        kind: "text",
        label: "Listen address",
        help: "`127.0.0.1`: this machine only. Any other address needs a token, or an email and a password, below. Safer still: an ssh tunnel, `ssh -L 8787:127.0.0.1:8787 <this machine>`.",
        after: "the console has to be restarted",
      },
      {
        table: "web",
        key: "port",
        kind: "int",
        label: "Port",
        help: "The console is then at `http://127.0.0.1:<port>`.",
        minimum: 1,
        after: "the console has to be restarted",
      },
      {
        table: "web",
        key: "token",
        kind: "secret",
        label: "Console token",
        help: "Empty: one is drawn once and kept in `~/.local/state/ponos/web/token`. Needed to listen beyond this machine.",
        after: "the console has to be restarted, and this page reopened with the new token",
      },
      {
        table: "web",
        key: "url",
        kind: "text",
        label: "Public address",
        help: "Where the console is reached from elsewhere, `https://…` behind a proxy or a tunnel. The Claude connector is this address followed by `/mcp`.",
      },
      {
        table: "web",
        key: "email",
        kind: "text",
        label: "Sign-in email",
        help: "With a password, the console asks for the two instead of the token. `PONOS_WEB_EMAIL` wins over it.",
        after: "the console has to be restarted",
        placeholder: "e.g. you@example.com",
        environment: "PONOS_WEB_EMAIL",
      },
      {
        table: "web",
        key: "password",
        kind: "secret",
        label: "Sign-in password",
        help: "`PONOS_WEB_PASSWORD` wins over it. Changing it signs every browser out; the token keeps working, for scripts.",
        after: "the console has to be restarted",
      },
      {
        table: "web",
        key: "library_max_mb",
        kind: "int",
        label: "Library: largest file (MB)",
        help: "The most a file of Context → Library may weigh. Those files are kept for good and read by the sessions; a heavier one is refused before it is sent.",
        minimum: 1,
      },
      {
        table: "web",
        key: "assistant_launches",
        kind: "bool",
        label: "The assistant may launch tickets",
        help: "The console's assistant, and any MCP client allowed to write, may put tickets in Ready and launch workflows — after showing them and what they are likely to cost, and waiting for your yes. Off: it only writes them, and you launch them from here.",
      },
    ],
  },
  {
    key: "pace",
    group: "execution",
    title: "Pace",
    blurb: "How often the board is checked, how many tickets run at once, and how long each one may take.",
    fields: [
      {
        table: "runner",
        key: "interval_seconds",
        kind: "int",
        label: "Check the board every",
        help: "The delay between two looks for Ready tickets. 10 starts a ticket within ten seconds; a look that finds nothing costs one request.",
        minimum: 1,
        after: "`ponos service on` writes it into the systemd timer",
        unit: "seconds",
      },
      {
        table: "runner",
        key: "max_concurrent",
        kind: "int",
        label: "Tickets in parallel",
        help: "How many Claude sessions run at the same time. Each is a full session: 2 suits a laptop.",
        minimum: 1,
      },
      {
        table: "runner",
        key: "timeout_minutes",
        kind: "int",
        label: "Time limit per ticket",
        help: "Past it, the session is stopped and the ticket fails, with the reason.",
        minimum: 1,
        unit: "minutes",
      },
      {
        table: "runner",
        key: "reply_max_per_day",
        kind: "int",
        label: "Replies per ticket in 24 hours",
        help: "Past it, the runner stops answering that ticket's comments, says so once and notifies you; write `@ponos resume` there to carry on. 0: no cap.",
      },
      {
        table: "runner",
        key: "log_max_mb",
        kind: "int",
        label: "Logs: ceiling",
        help: "The most the logs folder may hold. Past it, the oldest session logs are removed, down to 90 % of it — never those of a ticket in use.",
        minimum: 1,
        unit: "MB",
      },
    ],
  },
  {
    key: "validation",
    group: "execution",
    title: "Review",
    blurb: "Whether you review a ticket before it is validated. A type switched on never waits for you: once the session succeeds, the runner validates it itself and says so. A failed or blocked ticket is never validated.",
    fields: [
      {
        table: "runner",
        key: "force_validated_code",
        kind: "bool",
        label: "Code tickets",
        help: "The pull request is opened, its CI waited for, then merged. A merge GitHub refuses leaves the ticket in review, with the reason.",
      },
      {
        table: "runner",
        key: "force_validated_publication",
        kind: "bool",
        label: "Publication tickets",
        help: "What was prepared is published straight away, without waiting for your review.",
      },
      {
        table: "runner",
        key: "force_validated_writing",
        kind: "bool",
        label: "Writing tickets",
        help: "No effect today: a Writing ticket already ends in Done.",
      },
      {
        table: "runner",
        key: "force_validated_external",
        kind: "bool",
        label: "External action tickets",
        help: "No effect today: an External action ticket already ends in Done.",
      },
    ],
  },
  {
    key: "autonomy",
    group: "execution",
    title: "What a session may do alone",
    blurb: "Read by every session. What it does without asking, and what always waits for your word — so it stops asking the same question twice. One rule per line.",
    fields: [
      {
        table: "permissions",
        key: "allowed",
        kind: "lines",
        label: "Done without asking",
        help: "One action per line, in your own words. Cleared: the session asks about everything that is not in the ticket.",
      },
      {
        table: "permissions",
        key: "ask",
        kind: "lines",
        label: "Always asks you first",
        help: "One action per line. A session that reaches one stops and asks you.",
      },
    ],
  },
  {
    key: "claude",
    group: "models",
    title: "Provider and default model",
    blurb: "Who answers the sessions: Claude Code signed in as you, an Anthropic key, or OpenRouter. The first connection asks, and checks the answer works.",
    fields: [
      {
        table: "claude",
        key: "provider",
        kind: "choice",
        label: "Provider",
        help: "Only the CLI keeps Claude in Chrome and the wait for credits. Empty: OpenRouter when its sessions are routed there, the CLI otherwise.",
        choices: PROVIDERS,
        options: { cli: "Claude Code CLI — your subscription (claude login)", api_key: "Anthropic API key — billed by the token", openrouter: "OpenRouter — the key of the OpenRouter section" },
      },
      {
        table: "claude",
        key: "api_key",
        kind: "secret",
        label: "Anthropic API key",
        help: "From console.anthropic.com. Used only when the provider is the key; empty, `ANTHROPIC_API_KEY` from the environment is.",
      },
      {
        table: "runner",
        key: "model",
        kind: "text",
        label: "Default model",
        help: "`opus`, `sonnet` or `haiku`, for instance. Empty: Claude Code's own default. A ticket's Model column wins over it.",
        placeholder: "Claude Code's own default",
      },
    ],
  },
  {
    key: "credits",
    group: "models",
    title: "Credits",
    blurb: "How much of your subscription the runner may spend, and what it does at the limit.",
    fields: [
      {
        table: "runner",
        key: "wait_for_credits",
        kind: "bool",
        label: "Pause when the subscription limit is reached",
        help: "On: the ticket waits, ticked Waiting for credit, and starts again when the usage window resets. Off: every ticket fails until then.",
      },
      {
        table: "runner",
        key: "credit_stop_percent",
        kind: "int",
        label: "Stop at",
        help: "Ponos starts no new session past this share of the subscription — the session of 5 hours as much as the week. Sessions already running finish.",
        minimum: 50,
        maximum: 100,
        unit: "% of the subscription",
      },
      {
        table: "runner",
        key: "network_retries",
        kind: "int",
        label: "Tries after a network or API cut",
        help: "A session cut by the network is put back in line after 5, 15 then 45 minutes, this many times at most, then the ticket stops on the real cause. 0: it stops at once.",
      },
    ],
  },
  {
    key: "budget",
    group: "models",
    title: "Spending limits",
    blurb: "Ceilings in dollars. The amounts are the ones the Claude CLI reports: on a subscription, they are not necessarily what you pay.",
    fields: [
      {
        table: "budget",
        key: "daily_usd",
        kind: "text",
        label: "Most a day may cost",
        help: "In dollars. Past it, nothing new starts until midnight; you are told at 80 % and when it is reached. Empty: no limit.",
        placeholder: "no limit",
      },
      {
        table: "budget",
        key: "per_ticket_usd",
        kind: "text",
        label: "Most a session may cost",
        help: "In dollars. Handed to each session, which stops cleanly at it. Empty: no limit.",
        placeholder: "no limit",
      },
    ],
  },
  {
    key: "openrouter",
    group: "models",
    title: "OpenRouter (other models)",
    blurb: "One key for every other AI provider — a GPT, images, transcription. Sessions get it as `OPENROUTER_API_KEY`, and this console dictates with it.",
    fields: [
      {
        table: "openrouter",
        key: "key",
        kind: "secret",
        label: "OpenRouter key",
        help: "Starts with `sk-or-`, from openrouter.ai/keys. On its own it is only handed to the sessions; nothing about the runner changes.",
      },
    ],
  },
  {
    key: "ideas",
    group: "models",
    title: "Finding ideas on a schedule",
    blurb: "Ponos proposes ideas without being asked, while the console runs. The button on the Ideas page keeps working whatever is set here; the same settings are in its Settings window.",
    fields: [
      {
        table: "runner",
        key: "ideas_model",
        kind: "text",
        label: "Model that finds ideas",
        help: "Ten ideas per batch, in one short session. A light one is enough, e.g. `haiku`. Empty: Claude Code's own default.",
      },
      {
        table: "runner",
        key: "ideas_schedule",
        kind: "choice",
        label: "How often",
        help: "Off: only the button finds ideas.",
        choices: IDEAS_SCHEDULES,
        options: { off: "Never — only when asked", every_4h: "Every 4 hours", daily: "Every day", weekly: "Every week", hours: "Every N hours", cron: "A cron expression" },
      },
      {
        table: "runner",
        key: "ideas_at",
        kind: "text",
        label: "At what time",
        help: "For every day and every week, in this machine's timezone: 09:00.",
        placeholder: "09:00",
      },
      {
        table: "runner",
        key: "ideas_day",
        kind: "choice",
        label: "On which day",
        help: "For every week.",
        choices: WEEKDAYS,
      },
      {
        table: "runner",
        key: "ideas_every_hours",
        kind: "int",
        label: "Every",
        help: "For “Every N hours”: counted from the last pass.",
        minimum: 1,
        unit: "hours",
      },
      {
        table: "runner",
        key: "ideas_cron",
        kind: "text",
        label: "Cron expression",
        help: "Five fields — minute hour day month weekday — with `*`, lists, ranges and steps: `0 9 * * 1-5` is weekdays at nine.",
        placeholder: "0 9 * * 1-5",
      },
      {
        table: "runner",
        key: "ideas_scope",
        kind: "choice",
        label: "Which projects",
        help: "All of them includes the ones added later. A project's own page can still turn it off, or on.",
        choices: IDEAS_SCOPES,
        options: { all: "All projects", selected: "Selected projects" },
      },
      {
        table: "runner",
        key: "ideas_projects",
        kind: "text",
        label: "The selected projects",
        help: "Project ids or names, separated by commas. The Ideas page's window lists them with check boxes.",
        placeholder: "e.g. Website, Newsletter",
      },
      {
        table: "runner",
        key: "ideas_workspace",
        kind: "bool",
        label: "Ideas for the workspace",
        help: "Ideas that belong to no project, and may propose a project of its own.",
      },
      {
        table: "runner",
        key: "ideas_per_batch",
        kind: "int",
        label: "Ideas per pass and per project",
        help: "Ten by default, twenty at the most.",
        minimum: 1,
        maximum: 20,
      },
      {
        table: "runner",
        key: "ideas_skip_above",
        kind: "int",
        label: "Skip a project that has this many new ideas",
        help: "New ideas nobody has sorted yet. The skip is written in the journal. 0: never skipped.",
      },
      {
        table: "runner",
        key: "ideas_budget_usd",
        kind: "text",
        label: "Most a pass may spend",
        help: "In dollars, read between two projects. Empty: no ceiling.",
        placeholder: "e.g. 1.50",
      },
      {
        table: "runner",
        key: "ideas_notify",
        kind: "bool",
        label: "Tell me about new ideas",
        help: "One message on your channels after a pass that found some.",
      },
    ],
  },
  {
    key: "repositories",
    group: "code",
    title: "Repositories",
    blurb: "Where your git repositories are found — and cloned, when one is missing.",
    fields: [
      {
        table: "runner",
        key: "workspace_root",
        kind: "path",
        label: "Repositories folder",
        help: "Where your git repositories are, e.g. `~/workspace`. A project's repository is looked for here — and cloned here when it is missing.",
      },
    ],
  },
  {
    key: "github",
    group: "code",
    title: "GitHub accounts",
    blurb: "Which `gh` account works for each GitHub owner, when this machine uses several — yours and a client's. Left, the owner as in the repository's URL; right, the account as `gh auth status` lists it. Sign each one in once with `gh auth login`. An owner not listed here is worked under the active account.",
    pairs: "github",
    fields: [],
  },
  {
    key: "github-access",
    group: "code",
    title: "GitHub access",
    blurb: "How clones, pushes and pull requests reach GitHub: a GitHub App, or a personal access token. The token itself is pasted in the GitHub tab, which checks it; it is never kept in this file.",
    fields: [
      {
        table: "github_access",
        key: "mode",
        kind: "choice",
        label: "Reach GitHub with",
        help: "Empty: the App when one is connected and reaches the repository, then the token, then the `gh` accounts. Choosing one puts it first.",
        choices: GITHUB_MODES,
        options: { app: "GitHub App — installed on the repositories you pick", token: "Access token — a fine-grained token you create" },
      },
      {
        table: "github_access",
        key: "token",
        kind: "secret",
        label: "Access token",
        help: "A fine-grained token with Contents and Pull requests on read and write. The GitHub tab checks it before keeping it; here it is kept as typed. Empty, `PONOS_GITHUB_TOKEN` from the environment is used.",
      },
      {
        table: "github_access",
        key: "token_item",
        kind: "text",
        label: "Keep the token in a vault",
        help: "Instead of Ponos's vault: where another vault holds it, e.g. `pass:ponos/github` or `keyring:ponos-github`. The token can also come from `PONOS_GITHUB_TOKEN` in the environment.",
        placeholder: "pass:ponos/github",
        advanced: true,
      },
    ],
  },
  {
    key: "branches",
    group: "code",
    title: "Branches and pull requests",
    blurb: "From the branch a ticket starts on to the merge of its pull request.",
    fields: [
      {
        table: "runner",
        key: "base_branch",
        kind: "text",
        label: "Base branch",
        help: "The branch a ticket's branch starts from, e.g. `main`. Empty: the repository's default branch.",
        placeholder: "the repository's default branch",
      },
      {
        table: "runner",
        key: "merge_method",
        kind: "choice",
        label: "Merge a validated pull request as",
        help: "Applied when you move a ticket to Validated.",
        choices: MERGE_METHODS,
        options: { squash: "One commit (squash)", merge: "A merge commit (merge)", rebase: "Commits replayed (rebase)" },
      },
      {
        table: "claude",
        key: "attribution",
        kind: "bool",
        label: "Sign commits and pull requests as Claude",
        help: "On: Claude Code ends its commits with a `Co-Authored-By: Claude` line and its pull requests with « Generated with Claude Code ». Off: neither, whatever this machine's Claude Code settings say, and what slips through is taken out of the pull request and of its squash commit.",
      },
    ],
  },
  {
    key: "local_ci",
    group: "code",
    title: "Local CI before pull request",
    blurb: "Run the project's CI on this machine, in Docker, before the pull request is opened: a red one goes back to the same session to be fixed. The CI on GitHub still runs, and stays the check that counts.",
    fields: [
      {
        table: "runner",
        key: "local_ci",
        kind: "bool",
        label: "Local CI before pull request",
        help: "Once the session has committed, the command the project declares in its Settings tab runs — or its GitHub workflows, through `act` — and the session fixes what fails before anything is pushed. A project can turn it on or off for itself. Off: nothing changes.",
        needs: "docker",
      },
    ],
  },
  {
    key: "self_review",
    group: "code",
    title: "Self-review before pull request",
    blurb: "A short session reads the branch's diff against the ticket before the push, and the ticket's session is picked up once on what it finds blocking.",
    fields: [
      {
        table: "runner",
        key: "self_review",
        kind: "bool",
        label: "Self-review before pull request",
        help: "Once the session has committed, a session in plan mode reads the diff against the ticket's done criterion and the project's CLAUDE.md. What it finds blocking goes back to the ticket's session once; then the pull request opens and says what was fixed and what was left. Its cost is added to the ticket's. A project can turn it on or off for itself.",
      },
    ],
  },
  {
    key: "computer",
    group: "execution",
    title: "Computer use",
    blurb: "Let a session read and drive the desktop's applications with Cua Driver, when no API, CLI or Claude in Chrome does the job. Off by default; a password manager, a terminal and this console are always refused.",
    fields: [
      {
        table: "computer",
        key: "enabled",
        kind: "bool",
        label: "Computer use",
        help: "The one switch: off, no session is given the desktop, whatever the lists say. Every action is written in the ticket's journal — what is typed is not, only its length. Needs the `cua-driver` service: `ponos computer install`.",
      },
      {
        table: "computer",
        key: "tickets",
        kind: "bool",
        label: "Also for tickets run in the background",
        help: "Off: only the console's conversations, where you see what the agent does and can stop it. On: the tickets `ponos run` picks up may drive the desktop too.",
      },
      {
        table: "computer",
        key: "background",
        kind: "lines",
        label: "Applications in the background",
        help: "One name per line. Read through their accessibility tree alone: nothing is typed, nothing is clicked by coordinates, and your mouse stays yours.",
      },
      {
        table: "computer",
        key: "foreground",
        kind: "lines",
        label: "Applications in the foreground",
        help: "One name per line. Pixels and keyboard too: it can touch whatever is in front, so name only what you accept to see driven.",
      },
    ],
  },
  {
    key: "notify",
    group: "communication",
    title: "Notifications",
    blurb: "How the runner reaches you: this computer's screen, Telegram or Slack. A reply on Telegram or Slack becomes a comment on the ticket — which is what restarts a blocked one.",
    fields: [
      {
        table: "notify",
        key: "events",
        kind: "events",
        label: "Send a message when a ticket is",
        help: "Blocked: it asks you a question. Done: its work waits for your review. Failed: there is a log to read.",
        choices: EVENTS,
        options: { blocked: "Blocked", failed: "Failed", done: "Done" },
      },
      {
        table: "notify",
        key: "desktop",
        kind: "bool",
        label: "Notify on this computer's screen",
        help: "A desktop notification when a ticket finishes.",
      },
      {
        table: "notify",
        key: "digest",
        kind: "choice",
        label: "Send a digest",
        help: "The period's delivered tickets, cost, merge rate, stops and tickets waiting for you, in one message on Telegram or Slack. No Claude session, no cost.",
        choices: DIGESTS,
        options: { off: "Never", daily: "Every day", weekly: "Every week" },
      },
    ],
  },
  {
    key: "telegram",
    group: "communication",
    title: "Telegram",
    blurb: "A bot that writes to you, and reads what you answer.",
    fields: [
      {
        table: "notify.telegram",
        key: "token",
        kind: "secret",
        label: "Telegram bot token",
        help: "From @BotFather (/newbot). `ponos notify --pair` then finds the chat ID.",
      },
      {
        table: "notify.telegram",
        key: "chat",
        kind: "text",
        label: "Telegram chat ID",
        help: "Only this chat is read: anybody can write to a bot.",
        placeholder: "found by `ponos notify --pair`",
      },
    ],
  },
  {
    key: "slack",
    group: "communication",
    title: "Slack",
    blurb: "A bot in a channel of yours, which writes there and reads the thread.",
    fields: [
      {
        table: "notify.slack",
        key: "token",
        kind: "secret",
        label: "Slack bot token",
        help: "The `xoxb-…` one. Scopes: `chat:write`, and `channels:history` (`groups:history`, `im:history`) to read your replies.",
      },
      {
        table: "notify.slack",
        key: "channel",
        kind: "text",
        label: "Slack channel ID",
        help: "In Slack, ··· → View channel details, at the bottom. Then `/invite @your-bot` in the channel — the step everyone forgets.",
        placeholder: "e.g. C0123456789",
      },
    ],
  },
  {
    key: "replies",
    group: "communication",
    title: "Answers in comments",
    blurb: "Reply under one of the runner's reports, or name it, and it answers in the thread — having read the ticket and the repository, and changing nothing.",
    fields: [
      {
        table: "runner",
        key: "unblock",
        kind: "bool",
        label: "Look again at blocked tickets",
        help: "A session reads why each blocked ticket stopped and whether that still holds. Only a ticket whose cause is gone goes back to ready; the reason is written on it either way. It costs a session per ticket.",
      },
    ],
  },
]
