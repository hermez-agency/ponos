/**
 * Ponos's own installation rather than the computer: the channels it reports to, its version,
 * its database, and the processes a worktree left behind — `health/installation.py`.
 */

import { readFileSync, readlinkSync } from "node:fs"
import { basename, join } from "node:path"

import { shortId } from "@ponos/core"
import { ChannelError, type Config } from "@ponos/core/agent"
import { backups, type Database, disorder, type Drift, drift, going, KNOWN_VERSION, record, TooNew } from "@ponos/db"

import type { Channel } from "../channels/channel.ts"
import { openChannels } from "../channels/open.ts"
import { namesIn } from "../files.ts"
import { human } from "../folders.ts"
import { composeProjects, processes, type Process, worktreeOf, worktrees } from "../leftovers.ts"
import { quoted, which } from "../shell.ts"
import { check, firstLineOf, fix, type HealthCheck, type HealthDesk, installing, reason } from "./check.ts"

// -- the notifications -------------------------------------------------------------

/** What a channel's error code means, for the codes Slack answers with; the code itself stays quoted. */
const SAID = new Map([
  ["channel_not_found", "{{channel}} cannot find the channel, or the bot cannot see it."],
  ["not_in_channel", "The bot is not in the {{channel}} channel."],
  ["missing_scope", "The {{channel}} token lacks a permission."],
  ["invalid_auth", "{{channel}} refused the bot token."],
])

export async function notificationChecks({
  config: { notify },
  container,
  http,
  masking,
}: Pick<HealthDesk, "config" | "container" | "http" | "masking">): Promise<HealthCheck[]> {
  const live = openChannels({ http, mask: masking.mask }, notify)
  const found = [desktopNotifications(notify, container)]
  if (live.length === 0) {
    const said =
      "No messaging channel: [notify.telegram] or [notify.slack] to be told, and to answer, from your phone."
    return [...found, check("machine.notify", "info", "Notifications", said)]
  }
  for (const channel of live) found.push(await channelCheck(channel), ...answererChecks(channel, notify))
  const moments = { params: { moments: notify.events.join(", ") || "nothing" } }
  const answers = notify.replies
    ? "Answers come back as comments on the ticket."
    : "Replies are not read (notify.replies = false)."
  return [
    ...found,
    check("machine.notify", "info", "Notifications", "Sent on: {{moments}}.", moments),
    check("machine.notify", "info", "Notifications", answers),
  ]
}

function desktopNotifications({ desktop }: Config["notify"], container: boolean): HealthCheck {
  const title = "Desktop notifications"
  const info = (said: string) => check("machine.desktop", "info", title, said)
  if (!desktop) return info("Desktop notifications are off.")
  if (container) return info("No desktop in a container: Telegram or Slack are the way to be told.")
  if (!hasDisplay()) return info("Not applicable: this machine has no graphical session.")
  if (which("notify-send")) return check("machine.desktop", "ok", title, "Sent through notify-send.")
  const said = "Desktop notifications are asked for, but notify-send is missing."
  return check("machine.desktop", "warn", title, said, installing("notify-send"))
}

/** A graphical session to notify on: always true off Linux, where notify-send is not the way. */
function hasDisplay(): boolean {
  return process.platform !== "linux" || Boolean(process.env["DISPLAY"] || process.env["WAYLAND_DISPLAY"])
}

const paramsOf = ({ name }: Pick<Channel, "name">) => ({ channel: `${name.charAt(0).toUpperCase()}${name.slice(1)}` })

async function channelCheck(channel: Channel): Promise<HealthCheck> {
  const title = "{{channel}} notifications"
  const params = paramsOf(channel)
  try {
    const said = await channel.check()
    return check("machine.notify", "ok", title, "{{channel}}: {{said}}.", { params: { ...params, said } })
  } catch (error) {
    if (!(error instanceof ChannelError)) throw error
    const evidence = firstLineOf(error.message)
    const said = SAID.get(evidence.split(" ", 1)[0] ?? "") ?? "{{channel}} does not answer."
    return check("machine.notify", "error", title, said, {
      params,
      evidence,
      cause: "The token was revoked, or the chat or channel is wrong.",
      steps: ["Check the {{channel}} token and chat in Settings › Notifications."],
    })
  }
}

/**
 * Who may answer on this channel — said, because an answer can run code: it becomes a comment,
 * a comment wakes a ticket, and a ticket runs a session with `bypassPermissions`. Nobody named
 * is anybody who can write there: fine in a private chat, a door left open in a group.
 */
export function answererChecks(
  channel: Pick<Channel, "name" | "allowed">,
  { replies, telegram }: Pick<Config["notify"], "replies" | "telegram">,
): HealthCheck[] {
  if (!replies) return []
  const params = { ...paramsOf(channel), table: `notify.${channel.name}` }
  const title = "{{channel}} answers"
  if (channel.allowed.size > 0) {
    const said = "Answers are read from {{count}} users only ({{table}}.allowed_users)."
    const count = String(channel.allowed.size)
    return [check("machine.answerers", "ok", title, said, { params: { ...params, count } })]
  }
  const chat = channel.name === "telegram" ? (telegram["chat"] ?? "") : ""
  if (chat && !chat.startsWith("-")) {
    return [check("machine.answerers", "info", title, "A private chat: only you write in it.", { params })]
  }
  const said = "Anybody who can write on {{channel}} can answer, and an answer can wake a ticket."
  const steps = ["Name the people allowed in {{table}}.allowed_users."]
  return [check("machine.answerers", "warn", title, said, { params, steps })]
}

// -- the version -------------------------------------------------------------------

/** What the last look at the remote found, which `update.py` keeps; "" for what it does not say. */
function lastLook(state: string): { current: string; latest: string; reason: string; tag: string } {
  let kept: Record<string, unknown> = {}
  try {
    kept = record(readFileSync(join(state, "update.json"), "utf8")) ?? {}
  } catch {
    // Never looked: nothing known yet, which reads as “no version check”.
  }
  const text = (key: string) => (typeof kept[key] === "string" ? kept[key] : "")
  return { current: text("current"), latest: text("latest"), reason: text("reason"), tag: text("tag") }
}

/** This version, the newest one known, and how the one is followed by the other. */
export function versionChecks(
  { config: { runner }, container, state }: Pick<HealthDesk, "config" | "container" | "state">,
  version: string,
): HealthCheck[] {
  const title = "Version"
  const said = "Ponos {{version}}: what changed is in CHANGELOG.md."
  const here = check("machine.version", "info", title, said, { params: { version } })
  // In a container there is nothing to follow: the image is the version.
  if (container) {
    const evidence = "this is a container: a new version is a new image — docker compose pull && docker compose up -d"
    return [here, check("machine.version", "info", title, "A container is updated by pulling a new image.", { evidence })]
  }
  const channel = runner.update_channel
  const followed =
    channel === "main"
      ? "runner.update_channel = “main”: every commit of the branch it was installed from is followed."
      : "runner.update_channel = “{{channel}}”: the newest release tag (vX.Y.Z) is followed, never a commit in between."
  const updates = runner.auto_update
    ? "Checked by the daemon every {{every}}s (runner.auto_update): it installs a newer version and restarts on it, its sessions taken back."
    : "runner.auto_update = false: `ponos update` updates by hand."
  return [
    here,
    newestCheck(lastLook(state)),
    check("machine.update", "info", "Updates", followed, { params: { channel } }),
    check("machine.update", "info", "Updates", updates, { params: { every: String(runner.update_interval_seconds) } }),
  ]
}

const short = (commit: string): string => commit.slice(0, 8)

function newestCheck({ current, latest, reason: evidence, tag }: ReturnType<typeof lastLook>): HealthCheck {
  const title = "Version"
  if (evidence) {
    const said = "The newest version could not be compared with this one."
    return check("machine.version", "warn", title, said, { evidence })
  }
  if (current && latest && current !== latest) {
    const available = tag ? `${tag} (${short(latest)})` : short(latest)
    return check("machine.version", "warn", title, "{{current}} installed, {{available}} available.", {
      params: { current: short(current), available },
      steps: ["Run `ponos update`, or Update in the console's header."],
    })
  }
  if (!current) return check("machine.version", "info", title, "No version check has been made yet.")
  const newest = tag ? `${tag}, ${short(current)}` : short(current)
  return check("machine.version", "ok", title, "The newest version is installed ({{newest}}).", { params: { newest } })
}

// -- the database ------------------------------------------------------------------

const DATABASE = "Local database"

/**
 * The local database, at the schema this code knows, or how it differs. A table that is not
 * there is an error: what reads it fails without a word. Migrations applied in another order,
 * on the tables this code expects, are only told: a warning nobody can act on hides the next
 * one. The copy taken before the last migration is said with how to put it back.
 */
export function databaseChecks(board: Database): HealthCheck[] {
  const { client, location } = board
  const [size, wal] = board.sizes()
  const said =
    "{{location}}: schema version {{version}} of {{count}}, {{size}} on disk and {{wal}} of write-ahead log."
  const params = { location, version: String(board.version()), count: String(KNOWN_VERSION), size: human(size), wal: human(wal) }
  const checks = [check("machine.database", "ok", DATABASE, said, { params })]
  const [copy] = backups(location)
  if (copy) {
    const how =
      "Copy taken before the last migration: {{backup}}, at schema version {{backup_version}}. To go back to the version before it, stop the runner and the console, then run `{{restore}}`."
    const restore = { backup: copy.path, backup_version: String(copy.version), restore: restoring(location, copy.path) }
    checks.push(check("machine.database", "info", DATABASE, how, { params: restore }))
  }
  const differs = drift(client)
  const evidence = disorder(client)
  if (differs.said.length > 0) checks.push(drifted(location, differs))
  else if (evidence) {
    const other =
      "Its migrations were applied in another order than this code's, and its tables are the ones expected: nothing to do."
    checks.push(check("machine.database", "info", DATABASE, other, { evidence }))
  }
  return checks
}

/** Why the database does not open here, and for one a newer version migrated, how to go back. */
export function unopened(location: string, error: unknown): HealthCheck {
  const known = error instanceof TooNew ? backups(location).find(({ version }) => version <= KNOWN_VERSION) : undefined
  return check("machine.database", "error", DATABASE, "The local database cannot be used.", {
    evidence: reason(error),
    ...(known && {
      steps: [
        "Stop the runner and the console.",
        "Put back the copy taken before the migration, at schema version {{backup_version}}: `{{restore}}` — what was written since is lost.",
      ],
      params: { backup_version: String(known.version), restore: restoring(location, known.path) },
    }),
  })
}

/**
 * Run by the Node that runs Ponos: nothing says the machine has a `sqlite3` command. The copy
 * is SQLite's own, which takes in what the `-wal` still holds; the repair is one transaction.
 */
const COPY = "const {backup, DatabaseSync} = require('node:sqlite'); backup(new DatabaseSync(process.argv[1]), process.argv[2])"
const REPAIR =
  "const c = new (require('node:sqlite').DatabaseSync)(process.argv[1]); " +
  "for (const s of ['BEGIN', ...process.argv.slice(2), 'COMMIT']) c.exec(s)"

const typed = (...words: string[]): string => words.map(quoted).join(" ")

/** What differs, and the commands that add what is missing: said, not done — the file is the only copy of the board. */
function drifted(location: string, { repair, said }: Drift): HealthCheck {
  const why = "Its tables are not the ones this code expects: what uses them fails silently."
  const evidence = said.join("; ")
  if (repair.length === 0) {
    const steps = [
      "Do not change the file by hand: open an issue with the differences above, and work on a copy of it.",
    ]
    return check("machine.database", "error", DATABASE, why, { steps, evidence })
  }
  return check("machine.database", "error", DATABASE, why, {
    steps: [
      "Stop the runner and the console.",
      "Copy the file: `{{copy}}`.",
      "Add what is missing, without touching the rest: `{{repair}}`.",
      "Start them again, then run `ponos doctor`: the error is gone.",
    ],
    params: {
      copy: `(umask 077 && ${typed(process.execPath, "-e", COPY, location, `${location}.before-repair.bak`)})`,
      repair: typed(process.execPath, "-e", REPAIR, location, ...repair),
    },
    evidence,
  })
}

/** Its `-wal` and `-shm` go first: left beside the copy, SQLite would replay the newer file's last writes onto it. */
function restoring(location: string, copy: string): string {
  const [where, copied] = [quoted(location), quoted(copy)]
  return `rm -f ${where}-wal ${where}-shm && cp ${copied} ${where}`
}

// -- what was left running -----------------------------------------------------------

/** The commands quoted under a worktree's leftover processes: enough to know the dev server. */
const SHOWN = 5

/**
 * The worktrees of the tickets in progress here: what runs in them is theirs. A session going,
 * but also a ticket claimed between two sessions — its CI, its rebase, its retry: the dev
 * server it started is not left behind yet.
 */
export function sparedWorktrees({ board, claimed, live }: Pick<HealthDesk, "board" | "claimed" | "live">): Set<string> {
  const root = worktrees()
  const inFlight = new Set([...going(board, [...live(), ...claimed])].map(shortId))
  const spared = namesIn(root).filter((name) => inFlight.has(name.slice(name.lastIndexOf("-") + 1)))
  return new Set(spared.map((name) => join(root, name)))
}

/**
 * The containers and processes a session started in its worktree and left running, a worktree
 * at a time: a session leaves a dev server with its watchers, and one line a pid made the
 * band two screens long.
 */
export async function strayChecks(desk: Parameters<typeof sparedWorktrees>[0]): Promise<HealthCheck[]> {
  const root = worktrees()
  const title = "Left running"
  const spared = sparedWorktrees(desk)
  const composed = (await composeProjects(root)).filter(({ directory }) => !spared.has(worktreeOf(directory)))
  const held = new Map<string, Process[]>()
  for (const found of processes(root, spared)) {
    const where = worktreeAt(found.pid) || root
    held.set(where, [...(held.get(where) ?? []), found])
  }
  if (composed.length === 0 && held.size === 0) {
    return [check("machine.stray", "ok", title, "No container or process left running from a worktree.")]
  }
  const steps = ["Run `ponos clean --force` to stop them, once no run is in progress."]
  return [
    ...composed.map(({ directory, name }) =>
      check("machine.stray", "warn", title, "The Compose project {{name}} still has containers.", {
        params: { name },
        steps,
        evidence: directory,
      }),
    ),
    ...[...held].map(([worktree, left]) => {
      const name = basename(worktree)
      const shown = left.slice(0, SHOWN).map(({ command, pid }) => `${pid} ${command.slice(0, 100)}`)
      const confirm = "Stop the {{count}} process(es) left running in the worktree {{name}}?"
      return check("machine.stray", "warn", title, "{{count}} process(es) left running in the worktree {{name}}.", {
        params: { name, count: String(left.length) },
        steps,
        evidence: [...shown, ...(left.length > SHOWN ? ["…"] : [])].join("\n"),
        // Processes run from the root itself are no ticket's: `clean` decides.
        fix: worktree === root ? null : fix("stray_processes", "Stop", confirm, [], name),
      })
    }),
  ]
}

function worktreeAt(pid: number): string {
  try {
    return worktreeOf(readlinkSync(`/proc/${pid}/cwd`))
  } catch {
    return "" // gone meanwhile
  }
}
