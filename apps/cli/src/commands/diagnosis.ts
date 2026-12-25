/**
 * `ponos config`, the file brought to today's format and opened; `ponos notify`, the channels
 * tried — `commands/diagnosis.py`.
 */

import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"

import { ConfigError } from "@ponos/core/agent"
import { ChannelError, type Wire } from "@ponos/daemon/channels/channel.js"
import { openChannels } from "@ponos/daemon/channels/open.js"
import { telegramChats } from "@ponos/daemon/channels/telegram.js"
import { sendDigest } from "@ponos/daemon/digest.js"
import { convertConfig } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, dim, mistaken, ok, RESET, say, warn, YELLOW } from "../terminal.ts"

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
