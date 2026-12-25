/**
 * Every command of `ponos`, its arguments and its help — the parser of `__main__.py`.
 *
 * The words are the Python's, one for one: `help.test.ts` asks both for the help of every one
 * of them. What each does is in `commands/`, one module per domain.
 */

import { ENTRY_KINDS } from "@ponos/db"

import { type Argument, type Command, flag, option, positional } from "./arguments.ts"

const TICKET = "the ticket's ID, in any form"
const CATEGORIES = ["settings", "projects", "context", "memories", "goals", "schedules", "ideas", "skills"]

const verb = (name: string, help: string, ...given: readonly Argument[]): Command => ({ name, help, arguments: given })

/** The tickets themselves: what starts them, and what reads or tidies the board. */
const TICKETS: readonly Command[] = [
  verb(
    "run",
    "start now what can start (the daemon is asked, or this runs alone)",
    option("--ticket", "URL or ID of one ticket, whatever its status"),
    flag("--force", "with --ticket: take a place past the limit when none is free, once"),
    option("--limit", "maximum number of tickets for this run", { whole: true }),
    flag("--dry-run", "show without changing anything"),
  ),
  verb(
    "daemon",
    "hold the places and fill each one as it frees (what ponos.service runs)",
    flag("--dry-run", "show without changing anything"),
  ),
  verb("list", "list the ready tickets"),
  verb(
    "schedules",
    "what comes back on its own, and when",
    option("--run", "make its ticket now, without waiting", { metavar: "NAME" }),
    flag("--force", "with --run: even if the last one is still open"),
  ),
  verb(
    "subtypes",
    "the sub-types of the code tickets",
    flag("--backfill", "fill the empty ones from the title's prefix"),
    flag("--dry-run", "with --backfill: write nothing"),
    flag("--all", "with --backfill: done and cancelled tickets too — their closing date in the statistics becomes today"),
  ),
  verb(
    "diagnose",
    "a diagnostic ticket: find why something does not work, then the fixes",
    positional("symptom", "what does not work, as you would say it", { takes: "some" }),
    option("--project", "the project it is about, by name or id"),
    flag("--draft", "leave it in the drafts rather than ready"),
  ),
  verb("projects", "check the project → repository mapping"),
]

/** How things went, and what acts on a ticket. */
const READING: readonly Command[] = [
  verb("status", "daemon, console, places and queue, recent tickets"),
  verb(
    "history",
    "tickets already handled",
    option("-n --number", "how many tickets to show (default: 20)", { whole: true }),
    flag("--csv", "every session of a period as CSV, to re-bill a project (see --project, --month)"),
    option("--project", "with --csv: only this project's sessions"),
    option("--month", "with --csv: a month, 2026-10"),
    option("--since", "with --csv: first day, 2026-10-01 (default: 30 days ago)"),
    option("--to", "with --csv: last day (default: today)"),
  ),
  verb(
    "show",
    "a ticket's mission, result and journal (--result: the result alone)",
    positional("ticket", TICKET),
    flag("--result", "print the result alone, as it is"),
  ),
  verb(
    "move",
    "move a ticket to another status, as the console does (for an « On » prompt); to stop a session in progress, see ponos stop",
    positional("ticket", TICKET),
    positional("status", "draft, ready, paused, cancelled, review, done…"),
    option("--from", "refuse unless the ticket is still in this status", { as: "source", metavar: "STATUS" }),
    option("--at", 'hold it back until then: "2026-11-21 09:00", "demain 9h", "+2d"', { metavar: "WHEN" }),
  ),
  {
    ...verb(
      "fix",
      "rebase, resolve and fix a ticket blocked on its merge: red job, conflict, base moved",
      positional("ticket", TICKET),
      option("--choice", 'for a conflict that needs a choice: what to keep, "keep main\'s version"', { metavar: "TEXT" }),
    ),
    description:
      "The console's « Rebase, resolve and fix »: a session takes the pull request's branch up again, rebases it, " +
      "resolves its conflicts and fixes its red jobs, then the ticket goes the usual way, validation then merge. " +
      "Twice at most per ticket.",
  },
  {
    ...verb(
      "stop",
      "pause (or --abandon) a session in progress, one ticket or --all; none: list them",
      positional("ticket", TICKET, { takes: "optional" }),
      flag("--abandon", "abandon the ticket and remove its worktree"),
      flag("--all", "pause every session in progress"),
      flag("--yes", "do not ask to confirm"),
    ),
    description:
      "Stop a session the way the console's buttons do: the session ends, the worktree is saved on its branch " +
      "(or removed with --abandon), the ticket says so. Without a ticket nor --all, lists what is in progress " +
      "and stops nothing.",
  },
  {
    ...verb(
      "pause",
      "pause Ponos as a whole: nothing new starts, nothing is merged or published",
      flag("--now", "pause the sessions in flight too, their work saved"),
      option("--until", 'resume on its own then: "+1h", "demain 9h", "2026-12-01 09:00" — none: by hand', {
        takes: "some",
        metavar: "WHEN",
      }),
      flag("--yes", "do not ask to confirm --now"),
    ),
    description:
      "Pause Ponos as the console's Pause button does: the sessions in flight finish (or, with --now, are paused " +
      "too, their work saved), nothing new starts, nothing is merged or published; recurring tickets are still " +
      "born and wait. The console and the chat stay up. `ponos resume` starts again.",
  },
  verb(
    "resume",
    "resume Ponos after `ponos pause`; with a ticket, put that paused ticket back in Ready",
    positional("ticket", "a paused ticket's ID, in any form — none: Ponos itself", { takes: "optional" }),
  ),
  verb(
    "schedule",
    "hold a ticket back until a moment (`now` removes the date)",
    positional("ticket", TICKET),
    positional("when", '"2026-11-21 09:00", "demain 9h", "lundi 9h", "+2h", "+2d", or now', { takes: "some" }),
  ),
  verb(
    "comment",
    "comment on a ticket, as a reply from the console does",
    positional("ticket", TICKET),
    positional("text", "what to say", { takes: "some" }),
  ),
  verb(
    "on",
    "write a ticket's « On » prompt, run at each change of its status (empty clears)",
    positional("ticket", TICKET),
    positional("prompt", "what to run at each change; none clears it", { takes: "any" }),
  ),
  verb(
    "edit",
    "change fields of a ticket, as the console does (an empty value clears the field)",
    positional("ticket", TICKET),
    option("--title", "the title"),
    option("--body", "the mission, replaced whole (`-` reads it from stdin)"),
    option("--on", "the « On » prompt"),
    option("--priority", "a score from 0 to 100"),
    option("--model", "the model of the next session"),
    option(
      "--effort",
      "how hard the next session thinks: low, medium, high, xhigh (max is written xhigh: only the console chooses it)",
    ),
    option("--validation", "inherit, forced or free"),
    option("--project", "a project's name or id"),
    option("--type", "code, writing, external, publication…", { as: "kind" }),
    option("--subtype", "a code ticket's sub-type"),
    option("--at", 'hold it back until then: "demain 9h", "+2d"', { as: "scheduled" }),
    option(
      "--after",
      "the tickets it waits for, all of them, separated by commas: PON-36,PON-35 (empty: none) — a ready ticket " +
        "waits until they are done or validated",
    ),
  ),
  verb(
    "logs",
    "show a session's log (-f to follow)",
    positional("ticket", TICKET, { takes: "optional" }),
    flag("-f --follow", "keep printing what is written, until Ctrl-C"),
    flag("--raw", "the raw JSON stream"),
    flag("--runs", "list the ticket's runs from the local journal"),
    flag("--service", "the runner's and the console's own log, ponos.log, instead of a session"),
  ),
  verb(
    "doctor",
    "full diagnostics",
    flag("--tighten", "only close the state directory to other accounts: modes change, nothing is removed"),
  ),
]

/** Setting the installation up, moving it, keeping it current. */
const SETUP: readonly Command[] = [
  verb(
    "config",
    "convert a configuration from an older version, or open it",
    flag("--convert", "convert the file if it needs it, never open it"),
  ),
  verb(
    "extras",
    "the optional extras of the environment (browser): list, add, remove",
    positional("action", "what to do", { choices: ["list", "add", "remove"] }),
    positional("extra", "browser", { takes: "optional" }),
  ),
  verb(
    "chats",
    "the latest conversations of the console: id, date, title, project",
    option("-n --number", "how many conversations (default: 20)", { whole: true }),
    option("--search", "only those whose title or content mention this"),
  ),
  verb(
    "chat",
    "a conversation of the console as text (--tools: with the tool calls)",
    positional("conversation", "its id, as `ponos chats` or the console shows it"),
    flag("--tools", "also the tool calls and what they answered"),
  ),
  verb(
    "export",
    "write this Ponos to one archive — never the vault, never a secret",
    flag("--tickets", "with the tickets, their comments and history (the default), or without", { contrary: "--no-tickets" }),
    flag("--conversations", "also the conversations with the assistant"),
    option("--skip", "leave a category out; may be given more than once", { choices: CATEGORIES, repeats: true }),
    option("-o --output", "the file, or the folder, to write"),
  ),
  verb(
    "import",
    "read an archive of ponos export into this Ponos, merged by default",
    positional("archive", "the .zip ponos export wrote"),
    flag("--dry-run", "say what would be imported, write nothing"),
    flag("--replace", "empty the chosen categories first (ponos.db is copied beside itself before)"),
    flag("--yes", "confirm --replace without asking"),
    option("--only", "import this category only; may be given more than once", {
      choices: [...CATEGORIES, "tickets", "conversations"],
      repeats: true,
    }),
  ),
  {
    ...verb("migrate", "this Ponos moved whole to another machine — its vault included — and back"),
    verbs: {
      name: "action",
      help: "what to do (default: check)",
      commands: [
        verb("check", "what stands in the way, the worktrees, the recurrences to look at again"),
        verb(
          "export",
          "write this Ponos, secrets included, to one .tar.gz — sessions stopped",
          option("-o --output", "the file, or the folder, to write"),
        ),
        verb(
          "import",
          "replace this Ponos with an archive of migrate export; left paused",
          positional("archive", "the .tar.gz ponos migrate export wrote"),
          flag("--dry-run", "say what the import would do, write nothing"),
          flag("--yes", "confirm without asking"),
        ),
      ],
    },
    otherwise: "check",
  },
  verb(
    "update",
    "move the installation to the newest version",
    flag("--check", "say what is available, change nothing"),
    flag("--environment", "make the environment of the version in use again, and nothing else"),
    option("--node", "move to the version of Ponos that runs on Node: the newest, or this archive", { takes: "optional", metavar: "ARCHIVE" }),
    flag("--back", "go back from it to the last version that ran on Python"),
  ),
  verb("open", "open a ponos:// session link", positional("uri", "ponos://session/<id>?cwd=<path>")),
]

/** The service and its console, its keys, its doors, and the messages sent to your phone. */
const CONSOLE: readonly Command[] = [
  {
    ...verb("service", "the daemon and the console: on, off, status, or run in the foreground"),
    verbs: {
      name: "action",
      help: "what to do (default: status)",
      commands: [
        verb("on", "write the units, (re)start the daemon and the console"),
        verb("off", "stop the daemon, the console and the Tailscale doors"),
        verb("status", "the state of the systemd units"),
        verb(
          "run",
          "the web console in this terminal: board, command line and chat",
          option("--host", "what to bind (default: web.host, 127.0.0.1)"),
          option("--port", "what port to listen on (default: web.port)", { whole: true }),
          flag("--print-token", "print the console's token and exit"),
          flag("--sign-out-everywhere", "end every browser's and every OAuth connector's sign-in to the console, and exit"),
        ),
      ],
    },
    otherwise: "status",
  },
  {
    ...verb("mcp", "the MCP server's keys: draw, list, revoke (default: list)"),
    verbs: {
      name: "action",
      help: "what to do (default: list)",
      commands: [
        verb(
          "token",
          "draw a token for Claude Code",
          option("--name", "who it is for, as the journal will say it"),
          flag("--read-only", "read, never write"),
        ),
        verb(
          "revoke",
          "take back every key of one client",
          positional("client", "the client's id, as `ponos mcp list` shows it"),
        ),
        verb(
          "list",
          "the clients, and the last writes they asked for",
          option("-n --number", "how many writes to show (default: 20)", { whole: true }),
        ),
      ],
    },
    otherwise: "list",
  },
  verb(
    "hook",
    "what Claude Code runs before each tool: `hook pre-tool-use --rules FILE`",
    positional("event", "the hook's event", { choices: ["pre-tool-use"] }),
    option("--rules", "the session's rules file (guards.py)", { required: true }),
  ),
  {
    ...verb("vault", "Ponos's own vault: the keys sessions are given (default: list)"),
    verbs: {
      name: "action",
      help: "what to do (default: list)",
      commands: [
        verb("list", "the entries, without their values"),
        verb(
          "set",
          "keep a value, read from stdin or asked without echo — never an argument",
          positional("name", "the variable a session sees, NPM_TOKEN"),
          option("--project", "a project whose sessions are given it (again for another one)", { repeats: true }),
          flag("--all-projects", "given to the sessions of every project, those added later too"),
          option("--kind", "token (default), login (<NAME>_USER and <NAME>_PASSWORD) or note", { choices: ENTRY_KINDS }),
          option("--description", "what it is for"),
          option("--expires", "when it expires, YYYY-MM-DD"),
          option(
            "--url",
            "its site (https://…): where a login signs in, where a key is managed — given to sessions as <NAME>_URL",
          ),
        ),
        verb("rm", "remove an entry, for good", positional("name", "the entry's name"), flag("--yes", "without asking")),
        verb("rotate", "seal every entry again under a new key"),
      ],
    },
    otherwise: "list",
  },
  {
    ...verb("machine", "the console's Machine page: `machine totp` draws its second factor"),
    verbs: {
      name: "action",
      help: "what to do",
      commands: [
        verb(
          "totp",
          "draw a TOTP secret, asked before the desktop or the shell opens",
          option("--label", "the name the authenticator app shows"),
          flag("--off", "remove it: no second factor"),
        ),
      ],
    },
    otherwise: "totp",
  },
  verb(
    "computer",
    "computer use: the user service of Cua Driver (`install`, `status`)",
    positional(
      "action",
      "`install` writes and starts the user service of Cua Driver; `status` says if it runs; `orca on|off|status` " +
        "turns the GNOME screen reader on or off, and says if it is on",
      { takes: "optional", choices: ["install", "status", "orca"] },
    ),
    positional("setting", "with `orca`: what to do", { takes: "optional", choices: ["on", "off", "status"] }),
  ),
  verb(
    "tailscale",
    "the console on your tailnet, the MCP connector through Funnel",
    positional("action", "status (default), apply once, enable the unit, disable and withdraw, or watch", {
      takes: "optional",
      choices: ["status", "apply", "enable", "disable", "watch"],
    }),
    option("--interval", "seconds between two looks (watch)", { whole: true }),
  ),
  verb(
    "notify",
    "send yourself a test message, or pair a Telegram chat",
    positional("message", "what to send (default: a test line)", { takes: "optional" }),
    flag("--pair", "find the Telegram chat id and save it"),
    flag("--digest", "send the digest of the period under way now"),
  ),
]

const UPKEEP: readonly Command[] = [
  verb(
    "clean",
    "remove worktrees left by failures",
    flag(
      "--force",
      "remove the worktrees and scratch directories listed — uncommitted changes go with them — their branches and the " +
        "logs older than --days, and stop the containers and processes they left running; keeps a branch pushed with an " +
        "open pull request, or whose worktree held commits absent from the base or uncommitted changes",
    ),
    option("--days", "also drop logs older than this", { whole: true }),
  ),
]

export const TAGLINE = "Runs your tickets with Claude Code, on its own board."

export const PONOS: Command = {
  name: "ponos",
  help: "",
  description: TAGLINE,
  arguments: [flag("--version", "show program's version number and exit")],
  verbs: {
    name: "command",
    help: "the command to run",
    commands: [...TICKETS, ...READING, ...SETUP, ...CONSOLE, ...UPKEEP],
  },
}

/** The verbs of `ponos`: what the console's command bar is allowed to run. */
export const VERBS: readonly string[] = (PONOS.verbs?.commands ?? []).map(({ name }) => name).toSorted()
