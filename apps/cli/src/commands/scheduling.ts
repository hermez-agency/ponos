/** `ponos run` and `ponos daemon`: what starts sessions — `commands/scheduling.py`. */

import { join } from "node:path"

import { tell } from "@ponos/daemon/control.js"
import { foreground } from "@ponos/daemon/daemon.js"
import { installNewer } from "@ponos/daemon/installed/newer.js"
import { askLaunch, launchAnswer } from "@ponos/daemon/launches.js"
import { pass } from "@ponos/daemon/pass.js"
import { Busy, currentPause, type HistoryEntry, scheduler, scheduling, StoreError } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, dim, ok, pausedLine, RED, RESET, say, warn, YELLOW } from "../terminal.ts"

/**
 * Start now what can start. A daemon holding the places is the one that decides: it is woken, or
 * asked for that ticket. With none, this process is the scheduler for one run: it takes back what
 * a dead daemon left running, starts what is ready, and ends with its last session.
 */
export async function run(here: Here, given: Values): Promise<number> {
  const dryRun = given.flag("dry_run")
  const reference = given.text("ticket") ?? ""
  if (!dryRun && scheduler(here.state)) return askDaemon(here, given)
  const held = dryRun ? null : currentPause(here.state)
  if (held) {
    // What a daemon would refuse, this refuses too.
    say(`${YELLOW}${pausedLine(held)}${RESET} — nothing is run; \`ponos resume\` first`)
    return 1
  }
  const runner = here.runner({ dryRun, quiet: false })
  let places: ReturnType<typeof scheduling>
  try {
    places = scheduling(here.state)
  } catch (error) {
    if (!(error instanceof Busy)) throw error
    // A daemon came up between the look and the lock: it is the one to ask.
    await askDaemon(here, given)
    return 0
  }
  const limit = given.number("limit")
  let results: HistoryEntry[]
  // `run` is a scheduler too while it lasts: one that asks it to look must not kill it.
  process.on("SIGUSR1", () => {})
  try {
    if (await installNewer(runner)) say("    updated — the next run uses it")
    results = await pass(runner, { reference, announceIdle: process.stdout.isTTY === true, ...(limit !== undefined && { limit }) })
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    complain(`${RED}the board:${RESET} ${error.message}`)
    return 1
  } finally {
    places.release()
  }
  // One ticket out of three going wrong is not a service outage.
  return results.length > 0 && results.every(({ status }) => status === "failed") ? 1 : 0
}

/** In seconds: a preparation may clone a repository first. */
const LAUNCH_WAIT = 60

async function askDaemon(here: Here, given: Values): Promise<number> {
  const pid = scheduler(here.state)?.pid ?? 0
  const wake = () => tell(join(here.state, "daemon.sock"), "wake")
  const ticket = given.text("ticket")
  if (!ticket) {
    await wake()
    ok(`the daemon (pid ${pid}) is looking at the board now`)
    return 0
  }
  const id = askLaunch(ticket, { force: given.flag("force") })
  await wake()
  const answer = await launchAnswer(id, LAUNCH_WAIT)
  if (!answer) {
    warn(`the daemon (pid ${pid}) did not answer within ${LAUNCH_WAIT}s`)
    return 1
  }
  const { message, status } = answer
  if (status === "started") {
    ok(`started${message && ` — ${message}`}`)
    return 0
  }
  if (status === "full") {
    warn(`no free place: ${message}`)
    say(`    ${dim(`ponos run --ticket ${ticket} --force   to take one past the limit, once`)}`)
  } else bad(`not started: ${message}`)
  return 1
}

/** The daemon in the foreground: what its service and the image run. */
export function daemon(_here: Here, given: Values): Promise<number> {
  // It hears its own signals: an interrupt ends it in order, it does not cut it short.
  process.removeAllListeners("SIGINT")
  return foreground(given.flag("dry_run") ? { dryRun: true } : {})
}
