/**
 * The week on one screen: what was delivered, what it cost, what waits for you — `digest.py`.
 *
 * The console has the figures, and nobody opens it on a Friday evening. So the runner says
 * them once a period on the channel already in your pocket, without a session.
 *
 * **A period is named by the moment it ends**, and that is the key claimed *before* the message
 * goes: two passes, a retry after a crash, one of them takes the period. One no channel took
 * is given back.
 *
 * **A late look still delivers, an old one does not**: a laptop closed at 9:00 sends its digest
 * when it wakes, a digest turned on a Wednesday does not send Monday's.
 */

import { causeOf, classifyBlock, firstLine, knownBlock, STATUS, titleOf, type Voice } from "@ponos/core"
import { type Notify, reachesAway } from "@ponos/core/agent"
import { claimDigest, type HistoryEntry, listTickets, outcomesBetween, releaseDigest } from "@ponos/db"

import { isRefusal } from "./reports/desk.ts"
import type { Runner } from "./runner.ts"

const GRACE = 24 * 3600 * 1000
/** What the history calls a ticket delivered without a pull request. */
const DELIVERIES: readonly unknown[] = ["document", "delivery"]
/** How many waiting tickets are named; the rest are counted. */
const LISTED = 15
/** As `Date.getDay` counts them. */
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]

export interface Period {
  start: Date
  end: Date
}

/** The same hour on the wall that many days before, across a change of the clocks. */
function daysBefore(moment: Date, days: number): Date {
  const before = new Date(moment)
  before.setDate(before.getDate() - days)
  return before
}

type Setting = Pick<Notify, "digest" | "digest_day" | "digest_hour">

/** The latest period that is over, on this machine's clock; null when the digest is off. */
export function periodOver({ digest, digest_day, digest_hour }: Setting, now: Date): Period | null {
  if (digest !== "daily" && digest !== "weekly") return null
  const length = digest === "daily" ? 1 : 7
  const back = digest === "weekly" ? (now.getDay() - DAYS.indexOf(digest_day) + 7) % 7 : 0
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), digest_hour)
  let end = daysBefore(today, back)
  if (end > now) end = daysBefore(today, back + length)
  return { start: daysBefore(end, length), end }
}

/** The period to send now, if one is over and not too long ago. */
export function periodDue(setting: Setting, now: Date): Period | null {
  const found = periodOver(setting, now)
  return found && now.getTime() - found.end.getTime() <= GRACE ? found : null
}

export interface Figures {
  /** By project. */
  delivered: ReadonlyMap<string, number>
  cost: ReadonlyMap<string, number>
  /** By the cause's code. */
  stops: ReadonlyMap<string, number>
  opened: number
  merged: number
  sessions: number
}

const add = <K>(counts: Map<K, number>, key: K, more: number) => void counts.set(key, (counts.get(key) ?? 0) + more)
const word = (value: unknown): string => (typeof value === "string" ? value : "")

/** A ticket counts once, whatever number of lines it left; merged over opened moves with the reviews. */
export function countOutcomes(entries: readonly HistoryEntry[]): Figures {
  const cost = new Map<string, number>()
  const stops = new Map<string, number>()
  const projects = new Map<string, string>()
  const [opened, merged] = [new Set<string>(), new Set<string>()]
  for (const entry of entries) {
    const project = word(entry["project"])
    add(cost, project, Number(entry["cost_usd"]) || 0)
    const status = entry["status"]
    const ticket = (word(entry["id"]) || word(entry["ticket"])).replaceAll("-", "")
    if (status === "blocked" || status === "failed") {
      add(stops, knownBlock(word(entry["code"])) || classifyBlock(word(entry["reason"])), 1)
    } else if (status === "done" && ticket) {
      const wasOpened = Boolean(entry["merged"] || entry["pull_request"])
      if (entry["merged"]) merged.add(ticket)
      if (wasOpened) opened.add(ticket)
      if (wasOpened || DELIVERIES.includes(entry["kind"])) projects.set(ticket, project)
    }
  }
  const delivered = new Map<string, number>()
  for (const project of projects.values()) add(delivered, project, 1)
  return { delivered, cost, stops, opened: opened.size, merged: merged.size, sessions: entries.length }
}

export interface WaitingTicket {
  project: string
  title: string
  url: string
}

const day = (moment: Date): string => `${moment.getDate()}/${moment.getMonth() + 1}`
const most = <K>(counts: ReadonlyMap<K, number>) => [...counts].toSorted(([, one], [, other]) => other - one)
const total = (counts: ReadonlyMap<string, number>): number => [...counts.values()].reduce((sum, value) => sum + value, 0)

export function composeDigest(
  voice: Voice,
  { cost, delivered, merged, opened, sessions, stops }: Figures,
  waiting: readonly WaitingTicket[],
  { end, start, weekly }: Period & { weekly: boolean },
): string {
  const named = (project: string) => project || voice.say("digest-no-project")
  const lines = [weekly ? voice.say("digest-weekly", { since: day(start), until: day(end) }) : voice.say("digest-daily", { day: day(start) })]
  if (sessions === 0 && waiting.length === 0) {
    return [...lines, voice.say("digest-quiet"), voice.say("digest-nothing-waiting")].join("\n")
  }
  lines.push(voice.say("digest-delivered", { count: total(delivered) }))
  for (const [project, count] of most(delivered)) lines.push(`  · ${named(project)} ${count}`)
  const spent = total(cost)
  const spentOn = most(cost).filter(([, value]) => value).map(([project, value]) => `${named(project)} ${voice.money(value)}`)
  lines.push(voice.say("digest-cost", { total: voice.money(spent) }) + (spent ? ` — ${spentOn.join(", ")}` : ""))
  if (opened > 0) lines.push(voice.say("digest-merge", { rate: Math.round((100 * merged) / opened), merged, opened }))
  if (stops.size > 0) {
    const causes = most(stops).map(([code, count]) => `${causeOf(code).label[voice.language]} ${count}`)
    lines.push(voice.say("digest-stops", { count: total(stops), causes: causes.join(", ") }))
  }
  if (waiting.length === 0) return [...lines, voice.say("digest-nothing-waiting")].join("\n")
  lines.push(voice.say("digest-waiting", { count: waiting.length }))
  for (const { project, title, url } of waiting.slice(0, LISTED)) lines.push(`  · ${named(project)} — ${title}`, `    ${url}`)
  if (waiting.length > LISTED) lines.push(voice.say("digest-more", { count: waiting.length - LISTED }))
  return lines.join("\n")
}

const two = (value: number) => String(value).padStart(2, "0")

/** ISO to the minute, with this machine's offset: the key the Python gives the same period. */
function minutes(moment: Date): string {
  const offset = -moment.getTimezoneOffset()
  const zone = `${offset < 0 ? "-" : "+"}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`
  const date = `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`
  return `${date}T${two(moment.getHours())}:${two(moment.getMinutes())}${zone}`
}

export type DigestDesk = Pick<Runner, "board" | "config" | "dryRun" | "ledger" | "outward" | "projectOf" | "say" | "voice">

/**
 * Send the digest that is due — or, `asked` by hand, the one of the period under way. Whether a
 * channel took it: a board that does not answer, or no channel, leaves the period to the next look.
 */
export async function sendDigest(desk: DigestDesk, { asked = false, now = new Date() } = {}): Promise<boolean> {
  const { board, outward, voice } = desk
  const { notify } = desk.config
  const weekly = asked ? notify.digest !== "daily" : notify.digest === "weekly"
  if (!asked && (desk.dryRun || !reachesAway(notify))) return false
  const period = asked ? { start: daysBefore(now, weekly ? 7 : 1), end: now } : periodDue(notify, now)
  if (!period) return false
  const key = `${notify.digest}:${minutes(period.end)}`
  if (!asked && !claimDigest(board, key)) return false
  let sent = false
  try {
    const figures = countOutcomes(outcomesBetween(board, period.start, period.end))
    const text = composeDigest(voice, figures, await decisions(desk), { ...period, weekly })
    sent = (await outward.send(text)) > 0
  } catch (error) {
    if (!isRefusal(error)) throw error
    desk.say(`  ! the digest could not be written: ${firstLine(error)}`)
  }
  if (!sent && !asked) releaseDigest(board, key)
  return sent
}

/** The tickets waiting for a person, in review then blocked, with where to read them. */
async function decisions({ board, ledger, projectOf }: DigestDesk): Promise<WaitingTicket[]> {
  const waiting: WaitingTicket[] = []
  for (const status of [STATUS.review, STATUS.blocked]) {
    for (const ticket of listTickets(board, { status })) {
      const { name } = await projectOf(ticket)
      waiting.push({ project: name, title: titleOf(ticket), url: ledger.page(ticket.id).url })
    }
  }
  return waiting
}
