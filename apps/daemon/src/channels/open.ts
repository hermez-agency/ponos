/** Every channel the configuration names. */

import type { Notify, Wire } from "@ponos/core/agent"

import type { Channel, Settings } from "./channel.ts"
import { Slack } from "./slack.ts"
import { Telegram } from "./telegram.ts"

function settings(given: Readonly<Record<string, string>>, where: string): Settings | null {
  const { allowed_users = "", default_project = "", token } = given
  const at = given[where]
  if (!token || !at) return null
  return { token, where: at, allowed: new Set(allowed_users.split(/[,\s]+/).filter(Boolean)), defaultProject: default_project }
}

export function openChannels(wire: Wire, { slack, telegram }: Pick<Notify, "slack" | "telegram">): Channel[] {
  const [chat, room] = [settings(telegram, "chat"), settings(slack, "channel")]
  return [...(chat ? [new Telegram(wire, chat)] : []), ...(room ? [new Slack(wire, room)] : [])]
}
