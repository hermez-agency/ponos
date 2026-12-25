/** Sessions stopped, and Ponos paused as a whole — the other half of `commands/actions.py`. */

import { createInterface } from "node:readline/promises"

import type { PonosConsole } from "@ponos/console/alone/console.js"
import { pauseRunner, resumeRunner } from "@ponos/console/alone/halting.js"
import { byCodePoint, currentPause, getTicket, listTickets, StoreError, type TicketRecord } from "@ponos/db"
import { parseTimestamp, STATUS, trim, writtenLater } from "@ponos/core"
import { foldersOf } from "@ponos/daemon/ending.js"
import { currentBranch } from "@ponos/daemon/git/repository.js"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { complain, dim, mistaken, pausedLine, publicName, RED, refused, RESET, say, secondsSince, span, title } from "../terminal.ts"
import { findTicket, flushMoves, moveTicket, refusing } from "./acting.ts"

/** The tickets whose session is going, oldest first. */
export function running(here: Here): TicketRecord[] {
  return listTickets(here.board(), { status: STATUS.running }).toSorted((one, other) => byCodePoint(one.edited_at, other.edited_at))
}

/** `PON-142  Title  (project, 12 min)`. */
function lineOf({ board, pages }: PonosConsole, { edited_at, id, project, title: name }: TicketRecord): string {
  const since = parseTimestamp(edited_at)
  let where = "no project"
  try {
    if (project) where = pages.page(project).title || project
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    // A name is a courtesy: the line is said with the id when no page gives it.
    where = project
  }
  return `${publicName(board, id)}  ${name}  ${dim(`(${where}, ${since ? span(secondsSince(since)) : "?"})`)}`
}

/** A yes typed at the terminal, or given in advance with `--yes`; no terminal, no. */
export async function confirmed(question: string, already: boolean): Promise<boolean> {
  if (already) return true
  if (!process.stdin.isTTY) {
    refused(`${question} — nobody to ask here, pass --yes`)
    return false
  }
  return isYes(`${question} [y/N] `)
}

export async function isYes(question: string): Promise<boolean> {
  return ["y", "yes"].includes(trim(await asked(question)).toLowerCase())
}

export async function asked(question: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await lines.question(question)
  } finally {
    lines.close()
  }
}

/** The console's own seconds: `endSession` waits as long. */
const PATIENCE = 60

async function stopOne(console: PonosConsole, id: string, abandon: boolean): Promise<number> {
  const { board, tickets } = console
  const name = publicName(board, id)
  return refusing(async () => {
    const current = getTicket(board, id)?.status ?? ""
    if (current !== STATUS.running) return refused(`${name} is in “${current || "no status"}”, nothing to stop`)
    say(`Stopping ${name}… the session has up to ${PATIENCE} s to end`)
    await tickets.setStatus(id, abandon ? "cancelled" : "paused", current)
    const problem = await flushMoves(console)
    if (problem) return refused(problem)
    if (abandon) {
      say(`${name} abandoned, its worktree removed`)
      return 0
    }
    const [folder] = foldersOf(id)
    const branch = folder && (await currentBranch(folder))
    say(`${name} paused${branch ? `, work saved on the branch ${branch}` : ""}`)
    return 0
  })
}

const HOW = `
ponos stop <ticket>            pause its session, work saved on its branch
ponos stop <ticket> --abandon  stop it and remove its worktree
ponos stop --all               pause every session   (--yes: do not ask)`

/** Without a ticket and without `--all`, it lists what is running and stops nothing. */
export async function stop(here: Here, given: Values): Promise<number> {
  void here.config
  const [ticket, abandon, all, yes] = [given.text("ticket"), given.flag("abandon"), given.flag("all"), given.flag("yes")]
  const going = running(here)
  if (all && (ticket !== undefined || abandon)) return mistaken("--all pauses every session: no ticket, no --abandon")
  if (all) return stopAll(here, going, yes)
  if (ticket === undefined) {
    if (going.length === 0) say("No ticket in progress.")
    else {
      title(`${going.length} ticket(s) in progress`)
      for (const record of going) say(`  ${lineOf(here.console(), record)}`)
    }
    say(`\n${dim(HOW.slice(1))}`)
    return 0
  }
  const record = findTicket(here, ticket)
  if (!record) return 1
  const name = publicName(here.board(), record.id)
  if (record.status !== STATUS.running) return refused(`${name} is in “${record.status}”, nothing to stop`)
  if (abandon && !(await confirmed(`Abandon ${name} “${record.title}”? Its worktree is removed.`, yes))) {
    say("Nothing stopped.")
    return 1
  }
  return stopOne(here.console(), record.id, abandon)
}

async function stopAll(here: Here, going: readonly TicketRecord[], yes: boolean): Promise<number> {
  if (going.length === 0) {
    say("No ticket in progress, nothing to stop.")
    return 0
  }
  title(`${going.length} session(s) to pause`)
  for (const record of going) say(`  ${lineOf(here.console(), record)}`)
  if (!(await confirmed(`Pause these ${going.length} session(s)?`, yes))) {
    say("Nothing stopped.")
    return 1
  }
  let failed = 0
  for (const { id } of going) failed += await stopOne(here.console(), id, false)
  return failed > 0 ? 1 : 0
}

/** Pause Ponos as a whole, or change the mode and the end of the pause in force. */
export async function pause(here: Here, given: Values): Promise<number> {
  void here.config
  const until = trim((given.texts("until") ?? []).join(" "))
  const mode = given.flag("now") ? "now" : "drain"
  return refusing(async () => {
    writtenLater(until)
    const console = here.console()
    const going = mode === "now" ? running(here) : []
    if (going.length > 0) {
      title(`${going.length} session(s) to pause with Ponos`)
      for (const record of going) say(`  ${lineOf(console, record)}`)
      if (!(await confirmed(`Pause Ponos and these ${going.length} session(s)?`, given.flag("yes")))) {
        say("Nothing paused.")
        return 1
      }
      say("Stopping the sessions… each has up to a minute to end")
    }
    await pauseRunner(console, { mode, until, by: "terminal" })
    const problem = await flushMoves(console)
    const held = currentPause(here.state)
    if (!held) return refused("the pause was not kept")
    say(pausedLine(held))
    if (held.stopped.length > 0) say(`  ${held.stopped.length} session(s) paused, work saved — back in Ready at the resume`)
    if (problem) return onTheBoard(problem)
    say(dim("ponos resume   to start again"))
    return 0
  })
}

/** Without a ticket, Ponos resumed as a whole; with one, a paused ticket back in « Ready ». */
export async function resume(here: Here, given: Values): Promise<number> {
  const ticket = given.text("ticket")
  if (ticket) return moveTicket(here, { ticket, status: "ready", source: "paused" })
  const held = currentPause(here.state)
  if (!held) {
    say("Ponos is not paused.")
    return 0
  }
  const console = here.console()
  return refusing(async () => {
    await resumeRunner(console)
    const problem = await flushMoves(console)
    say(`Ponos resumed${held.stopped.length > 0 ? ` — ${held.stopped.length} ticket(s) back in Ready` : ""}`)
    return problem ? onTheBoard(problem) : 0
  })
}

function onTheBoard(problem: string): 1 {
  complain(`${RED}the board:${RESET} ${problem}`)
  return 1
}
