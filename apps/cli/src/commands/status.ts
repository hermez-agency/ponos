/** `ponos status`: the services, the places, the credits, the board — `commands/status.py`. */

import { cents, lines, parseTimestamp, PROPERTIES, round, STATUS } from "@ponos/core"
import { type Config, ConfigError, systemd, which } from "@ponos/core/agent"
import { SubscriptionUsage } from "@ponos/daemon/usage.js"
import {
  CreditWaits,
  currentPause,
  DatabaseError,
  type HistoryEntry,
  historyTotals,
  isDatabaseFailure,
  lastOutcomes,
  lastPlaces,
  scheduler,
  Spending,
  StoreError,
} from "@ponos/db"

import type { Here } from "../here.ts"
import { bad, clock, colourOf, DIM, dim, GREEN, kept, moment, ok, pausedLine, RESET, say, secondsSince, span, title, warn } from "../terminal.ts"
import { entryName, minutesOf } from "./past.ts"

/** The configuration, or the red line that says why there is none. */
export function readOr(here: Here): Config | null {
  try {
    return here.read()
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    bad(error.message)
    return null
  }
}

export async function status(here: Here): Promise<number> {
  const config = readOr(here)
  if (!config) return 2
  title("Services")
  await services(here, config)
  const held = currentPause(here.state)
  if (held) warn(`${pausedLine(held)} — nothing new is started, merged or published`)
  places(here)
  await credits(here, config)
  budget(here, config)
  const { allowed, ask } = config.permissions
  ok(`permissions: ${allowed.length} done alone, ${ask.length} always asked`)
  title("Board")
  board(here)
  title("Recent tickets")
  return recent(here)
}

const isActive = async (unit: string) => ((await systemd.systemctl("is-active", unit)) ?? "").trim()

/** The units, or the loop where there is no systemd. */
export async function services(here: Here, { web }: Config): Promise<void> {
  if (!which("systemctl")) {
    const holder = scheduler(here.state)
    if (holder) ok(`no systemd — \`ponos daemon\` runs (pid ${holder.pid})`)
    else warn("no systemd and no daemon — no ticket is taken until `ponos daemon` is started")
    return
  }
  daemonLine(await systemd.read(true))
  // The console runs by default, so its absence is worth a line.
  const console = await isActive("ponos-web.service")
  ;(console === "active" ? ok : warn)(`ponos-web.service: ${console || "not installed"}`)
  say(`    ${dim(console === "active" ? `http://${web.host}:${web.port}` : "ponos service on   to start it")}`)
  // Off unless somebody published `/mcp`: its absence is the ordinary case.
  const tailnet = await isActive("ponos-tailscale.service")
  if (tailnet === "active") ok("ponos-tailscale.service: active")
  else kept(`ponos-tailscale.service: ${tailnet || "not installed"}`)
}

function daemonLine({ active, enabled, restarts }: systemd.Service): void {
  if (active === "active") return ok(`ponos.service: running${restarts > 0 ? ` — restarted ${restarts} time(s)` : ""}`)
  if (enabled === "enabled") {
    bad(`ponos.service: enabled, but ${active || "stopped"}`)
    return say(`    ${dim("ponos service on   to start it")}`)
  }
  warn(`ponos.service: ${enabled}`)
  say(`    ${dim("ponos service on   to install and start it")}`)
}

/** What the scheduler wrote of its places. */
interface Snapshot {
  pid?: number
  width?: number
  free?: number
  busy?: { title?: string; kind?: string; project?: string; since?: number }[]
  projects?: Record<string, { busy: number; limit: number }>
  queue?: { title?: string; why?: string; detail?: string }[]
}

/** Why a ticket of the queue waits. */
const WAITS = new Map([
  ["places", "every place is taken"],
  ["project", "its project is at its limit"],
  ["after", "waits for {detail}"],
  ["date", "not before {detail}"],
  ["credits", "out of credit"],
  ["reserve", "the credit reserve is reached"],
  ["paused", "Ponos is paused"],
])

/** The places — taken, free, per project — and the queue, with why each waits. */
function places(here: Here): void {
  const holder = scheduler(here.state)
  if (!holder) return warn("no daemon holds the places — `ponos run` starts what is ready, alone")
  const since = parseTimestamp(holder.since)
  say(`  ${dim(`scheduler: pid ${holder.pid}${since ? `, since ${moment(since)} (${span(secondsSince(since))})` : ""}`)}`)
  const written = lastPlaces(here.board()) as Snapshot | null
  if (written?.pid !== holder.pid) return say(`  ${dim("its places are not written down yet")}`)
  const { busy = [], free = 0, projects = {}, queue = [], width = 0 } = written
  ok(`places: ${busy.length} taken, ${free} free, of ${width}`)
  for (const { kind = "", project, since: at, title: named } of busy) {
    const what = named || (kind === "replies" ? "the answers to comments" : kind)
    const took = span(Date.now() / 1000 - (at || Date.now() / 1000))
    say(`    ${DIM}▸${RESET} ${what}${dim(`${project ? ` · ${project}` : ""} — ${took}`)}`)
  }
  for (const [name, counted] of Object.entries(projects).toSorted(([one], [other]) => (one < other ? -1 : 1))) {
    say(`    ${dim(`${name}: ${counted.busy} of ${counted.limit} place(s)`)}`)
  }
  if (queue.length === 0) return say(`  ${dim("queue: empty")}`)
  say(`  queue: ${queue.length} ticket(s)`)
  for (const { detail = "", title: named = "", why = "" } of queue) {
    say(`    ${DIM}…${RESET} ${named}  ${dim((WAITS.get(why) ?? why).replace("{detail}", detail))}`)
  }
}

const at = (seconds: number) => new Date(seconds * 1000)
/** A reading's date and hour: `19/11 15:44`. */
const read = (seconds: number) => {
  const [date, month] = [at(seconds).getDate(), at(seconds).getMonth() + 1].map((one) => String(one).padStart(2, "0"))
  return `${date}/${month} ${clock(at(seconds))}`
}

/**
 * What is left of the subscription, and what waits for it: a runner that is on, has tickets and
 * does nothing looks broken when it is only waiting for its window to roll over.
 */
async function credits(here: Here, { runner }: Config): Promise<void> {
  const waits = new CreditWaits(here.board())
  const [spent, reserved] = [waits.held("spent"), waits.held("reserve")]
  if (spent) warn(`out of credit — nothing is run until ${clock(at(spent))}`)
  const usage = new SubscriptionUsage(here.http)
  const reading = await usage.read()
  const reserve = runner.credit_reserve_percent
  if (reserved) {
    warn(`${reserve}% of the subscription is held in reserve — nothing new is started until ${clock(at(reserved))}`)
  }
  if (!reading) {
    const seen = usage.lastRead()
    return warn(`subscription usage unknown — ${seen ? `last read ${read(seen)}` : "never read"} — the reserve cannot hold`)
  }
  for (const { name, percent, resetsAt } of reading.windows) {
    const label = name === "five_hour" ? "session (5 h)" : "week"
    const line = `${round(percent)}% of the ${label} spent${resetsAt ? `, resets ${moment(at(resetsAt))}` : ""}`
    ;(reserved && percent >= 100 - reserve ? warn : ok)(line)
  }
  ok(`read ${read(reading.readAt)}, ${reserve}% held in reserve`)
}

/** The spending limits, and today's against the daily one. */
function budget(here: Here, { budget: limits, runner }: Config): void {
  const { daily_usd: daily, on_usd: cap, per_ticket_usd: each } = limits
  if (daily > 0) {
    const today = new Spending(here.board(), here.state, () => {}).today()
    const over = today >= daily
    const line = `${cents(today)} $ spent today, daily limit ${cents(daily)} $`
    ;(over ? warn : ok)(`${line}${over ? " — nothing new is started until midnight" : ""}`)
  }
  if (each > 0) ok(`per-ticket limit ${cents(each)} $`)
  if (runner.on) {
    ok(`« On » prompts: ${cap > 0 ? `${cents(cap)} $ each` : "no spending limit"}, ${runner.on_max_depth} generation(s) of chained tickets`)
  }
}

/** A database this code cannot read is one red line in its own section: the rest was read without it. */
const isUnreadable = (error: unknown): error is Error =>
  error instanceof StoreError || error instanceof DatabaseError || error instanceof ConfigError || isDatabaseFailure(error)

/** How many tickets each column holds, the ready one in green. */
function board(here: Here): void {
  try {
    const counts = new Map<string, number>()
    for (const { properties } of here.runner().ledger.query("tickets")) {
      const name = String(properties[PROPERTIES.status] ?? "") || "—"
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    if (counts.size === 0) say(`  ${dim("no ticket")}`)
    for (const [name, number] of [...counts].toSorted(([, one], [, other]) => other - one)) {
      say(`  ${name === STATUS.ready ? GREEN : DIM}${String(number).padStart(3)}${RESET}  ${name}`)
    }
  } catch (error) {
    if (!isUnreadable(error)) throw error
    bad(`The board cannot be read: ${lines(error.message)[0] ?? ""}`)
  }
}

/** The last five tickets handled, and what was spent so far. */
function recent(here: Here): number {
  let entries: HistoryEntry[]
  let spend: number
  try {
    entries = lastOutcomes(here.board(), 5)
    ;({ spend } = historyTotals(here.board()))
  } catch (error) {
    if (!isUnreadable(error)) throw error
    bad(error.message)
    return 1
  }
  if (entries.length === 0) say(`  ${dim("none")}`)
  for (const entry of entries) {
    const outcome = String(entry["status"] ?? "?")
    say(`  ${colourOf(outcome)}${outcome.padEnd(7)}${RESET} ${entryName(here, entry)}${minutesOf(entry)}`)
    const detail = String(entry["pull_request"] || entry["reason"] || "")
    if (detail) say(`          ${dim(Array.from(detail).slice(0, 90).join(""))}`)
  }
  if (spend) say(`\n  ${dim(`reported spend so far: $${cents(spend)}`)}`)
  return 0
}
