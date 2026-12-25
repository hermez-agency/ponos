/**
 * `ponos doctor`, whether the installation works; `ponos config`, the file brought to today's format and opened; `ponos notify`, the channels
 * tried — `commands/diagnosis.py`.
 */

import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"

import { ChannelError, ConfigError, type HealthCheck, telegramChats, type Wire } from "@ponos/core/agent"
import { openChannels } from "@ponos/daemon/channels/open.js"
import { sendDigest } from "@ponos/daemon/digest.js"
import { filled, problemsIn, runHealth, tightenState, unopened } from "@ponos/daemon/health/index.js"
import { version } from "@ponos/daemon/version.js"
import { convertConfig, DatabaseError, isDatabaseFailure } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, dim, GREEN, mistaken, ok, RED, RESET, say, title, warn, YELLOW } from "../terminal.ts"

/** What a group of checks is called on a terminal. */
const GROUP_TITLES: Readonly<Record<string, string>> = {
  board: "Board",
  github: "GitHub",
  claude: "Claude",
  projects: "Projects",
  machine: "Machine",
  settings: "Settings",
}

/** The checks of `health/`, every one of them, said on a terminal. */
export async function doctor(here: Here, given: Values): Promise<number> {
  if (given.flag("tighten")) return tightened(here.state)
  title("Configuration")
  try {
    ok(here.read().path)
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    bad(error.message)
    return 2
  }
  const checks = await everyCheck(here)
  let group = ""
  for (const check of checks) {
    if (check.group !== group) title(GROUP_TITLES[check.group] ?? check.group)
    group = check.group
    sayCheck(check)
  }
  const problems = problemsIn(checks)
  if (problems > 0) {
    say(`\n${RED}${problems} problem(s) to fix.${RESET}`)
    return 1
  }
  say(`\n${GREEN}Everything is in place.${RESET}`)
  return 0
}

/** Every check reads the board: one that does not open is the only thing to say, with how to go back. */
async function everyCheck(here: Here): Promise<HealthCheck[]> {
  try {
    here.board()
  } catch (error) {
    if (!(error instanceof DatabaseError || isDatabaseFailure(error))) throw error
    return [unopened(join(here.state, "ponos.db"), error)]
  }
  return runHealth(here.runner(), version())
}

/** `ponos doctor --tighten`: the state directory closed to other accounts, and only that. */
function tightened(state: string): number {
  const { refused, tightened: closed } = tightenState(state)
  ok(`${state}: ${closed} entries tightened — modes only, nothing removed`)
  if (refused > 0) {
    warn(
      `${refused} entries could not be changed: another account owns them (a container's` +
        " files, most often) — the folder they are in is closed",
    )
  }
  return 0
}

const under = (line: string): void => say(`    ${dim(line)}`)

/** One check: its verdict, and under one that is not green, why and what to do. */
function sayCheck(check: HealthCheck): void {
  const read = (template: string) => filled(check, template)
  const { cause, evidence, notes, state, steps, url } = check
  const line = `${read(check.title)}: ${read(check.said)}`
  if (state === "info") say(`  ${dim(line)}`)
  else if (state === "ok") ok(line)
  else {
    if (state === "error") bad(line)
    else warn(line)
    if (cause) under(read(cause))
    for (const step of steps) under(`- ${read(step)}`)
    if (url) under(url)
  }
  for (const { name, said } of notes) under(`“${name}”: ${said.join("; ")}`)
  if (evidence) for (const each of evidence.trimEnd().split("\n")) under(each)
}

/** A file just converted is not opened: an editor would cover what is said of it. The next time opens it. */
export function config(here: Here, given: Values): number {
  const file = here.file()
  const { path } = file
  if (!existsSync(path)) {
    complain(`${path} does not exist — run install.sh again`)
    return 1
  }
  try {
    const { backup, moved, notes, removed } = convertConfig(file, here.board())
    for (const line of moved) say(`  moved    ${line}`)
    for (const line of removed) say(`  removed  ${line}`)
    for (const line of notes) say(`  ${YELLOW}note${RESET}     ${line}`)
    const changed = moved.length > 0 || removed.length > 0 || backup !== null
    if (changed) say(`${path} is in today's format — the previous one is kept as ${backup ?? path}`)
    file.load()
    if (changed) return 0
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return mistaken(error)
  }
  if (given.flag("convert")) {
    say(`${path} is already in today's format: nothing to convert`)
    return 0
  }
  const editor = process.env["EDITOR"] || process.env["VISUAL"] || "nano"
  return spawnSync(editor, [path], { stdio: "inherit" }).status ?? 1
}

/**
 * Prove that a channel works before a question depends on it: it is the one part of the runner
 * that fails silently by design — nothing goes wrong on a ticket, you never hear of it.
 */
export async function notify(here: Here, given: Values): Promise<number> {
  const settings = here.config.notify
  const wire = { http: here.http, mask: (text: string) => here.vault().masking.mask(text) }
  if (given.flag("pair")) return pair(here, wire, settings.telegram["token"] ?? "")
  const channels = openChannels(wire, settings)
  if (channels.length === 0) {
    warn("no channel configured")
    say(`  ${dim(
      "[notify.telegram] token + chat, or [notify.slack] token + channel" +
        "\n  ponos config   to fill them in" +
        "\n  ponos notify --pair   to find your Telegram chat id",
    )}`)
    return 1
  }
  if (given.flag("digest")) return digest(here)
  const text = given.text("message") || "Ponos speaking. Questions arrive here, and what you answer lands on the ticket."
  let problems = 0
  for (const channel of channels) {
    const { name } = channel
    try {
      const who = await channel.check()
      if (await channel.send(text)) {
        ok(`${name} — ${who}`)
        continue
      }
      bad(`${name} — connected as ${who}, but the message was refused`)
    } catch (error) {
      if (!(error instanceof ChannelError)) throw error
      bad(`${name} — ${error.message}`)
    }
    problems += 1
  }
  if (problems > 0) return 1
  say(`\n${dim("replies come back on the next run (ponos run)")}`)
  return 0
}

/** Now, to see what it says before Monday does. */
async function digest(here: Here): Promise<number> {
  const sent = await sendDigest(here.runner(), { asked: true })
  if (sent) ok("digest sent")
  else bad("the digest was not sent")
  return sent ? 0 : 1
}

/**
 * Find the chat's id by reading who has written to the bot. Nobody can look it up, and the
 * usual advice is to paste the token in somebody else's bot, which hands them the channel.
 */
async function pair(here: Here, wire: Wire, token: string): Promise<number> {
  if (!token) {
    bad("[notify.telegram] token is not set")
    say(`  ${dim("@BotFather → /newbot → paste the token into the configuration")}`)
    return 1
  }
  let found: Awaited<ReturnType<typeof telegramChats>>
  try {
    found = await telegramChats(wire, token)
  } catch (error) {
    if (!(error instanceof ChannelError)) throw error
    bad(`Telegram refused: ${error.message}`)
    return 1
  }
  const [chat, ...others] = found
  if (!chat) {
    warn("nobody has written to this bot in the last 24 hours")
    say(`  ${dim("open the chat with your bot, say anything, and run this again")}`)
    return 1
  }
  if (others.length > 0) {
    warn(`${found.length} chats have written to this bot — pick one and set it by hand:`)
    for (const { id, name } of found) say(`  ${id}  ${dim(name)}`)
    return 1
  }
  const file = here.file()
  file.edit([{ table: "notify.telegram", key: "chat", value: chat.id }])
  ok(`paired with “${chat.name}” (${chat.id}) — written to ${file.path}`)
  say(`  ${dim("ponos notify   to send yourself a first message")}`)
  return 0
}
