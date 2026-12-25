/** What acts on one ticket: the moves the console makes — `commands/actions.py`. */

import { readFileSync } from "node:fs"
import { setTimeout as after } from "node:timers/promises"

import type { PonosConsole } from "@ponos/console/alone/console.js"
import { decide } from "@ponos/console/alone/decisions.js"
import { Refusal } from "@ponos/console/alone/answers.js"
import type { TicketFields } from "@ponos/console/alone/tickets.js"
import { Invalid, STATUS, type State, trim, UnknownProject } from "@ponos/core"
import { GitError } from "@ponos/daemon/git/repository.js"
import { getTicket, NotFound, resolveTicket, StoreError, type TicketRecord } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { complain, mistaken, publicName, RED, refused, RESET, say } from "../terminal.ts"
import { tell } from "./telling.ts"

/** What says no to a move, in words somebody can act on; anything else is a bug, and is thrown. */
const REFUSALS = [Invalid, NotFound, StoreError, UnknownProject, Refusal, GitError]

export async function refusing(work: () => Promise<number>): Promise<number> {
  try {
    return await work()
  } catch (error) {
    if (!REFUSALS.some((kind) => error instanceof kind)) throw error
    return refused(error)
  }
}

/** The one ticket an ID in any form names — `PON-142`, full, short, or a ticket's URL — or null, said. */
export function findTicket(here: Here, wanted: string): TicketRecord | null {
  const found = resolveTicket(here.board(), wanted)
  if (!found) complain(`No ticket for ${wanted}`)
  return found
}

/**
 * Send every move waiting in the outbox, as many times as its patience allows; "" once they are
 * all on the board, else what the first refused one says.
 */
export async function flushMoves({ outbox }: Pick<PonosConsole, "outbox">): Promise<string> {
  for (let tried = 0; tried < 4; tried += 1) {
    const wait = outbox.flush()
    const marks = [...outbox.marks().values()]
    if (marks.length === 0) return ""
    const stopped = marks.find(({ state }) => state !== "pending")
    if (stopped) return stopped.error || `the board did not take ${stopped.status}`
    await after(Math.min(wait, 5) * 1000)
  }
  return "the board did not answer in time"
}

/** Every word taken for a status, and the column it means: the board's keys, and what it writes. */
const COLUMNS = new Map<string, State>([
  ...(Object.keys(STATUS) as State[]).map((key) => [key, key] as const),
  ...(Object.entries(STATUS) as [State, string][]).map(([key, written]) => [written, key] as const),
])
const columnOf = (word: string) => COLUMNS.get(trim(word).toLowerCase())

interface Moving {
  ticket: string
  status: string
  source?: string | undefined
  at?: string | undefined
}

/** Move a ticket to another status, the way the console does. */
export async function moveTicket(here: Here, { at = "", source, status, ticket }: Moving): Promise<number> {
  void here.config
  const column = columnOf(status)
  if (!column) return mistaken(`unknown status “${status}” — one of ${Object.keys(STATUS).toSorted().join(", ")}`)
  const from = source === undefined ? undefined : columnOf(source)
  if (source !== undefined && !from) return mistaken(`unknown status “${source}” for --from`)
  const seen = from && STATUS[from]
  const record = findTicket(here, ticket)
  if (!record) return 1
  const { tickets, outbox, board } = here.console()
  return refusing(async () => {
    // The date first: a ticket made ready must not be seen by the daemon before it.
    const dated = at ? tickets.setScheduled(record.id, at).scheduled : ""
    const current = getTicket(board, record.id)?.status ?? ""
    if (!seen && current === STATUS[column]) {
      say(dated ? `${record.title} stays in “${current}”, scheduled for ${dated}` : `${record.title} is already in “${current}”`)
      return 0
    }
    if (seen && current !== seen) return refused(`${record.title} is in “${current || "no status"}”, not “${seen}”`)
    await tickets.setStatus(record.id, column, current)
    const problem = await flushMoves({ outbox })
    if (problem) return refused(problem)
    // What it is in now: a ticket made ready whose moment has not come waits.
    const landed = getTicket(board, record.id)?.status ?? ""
    const later = dated ? `, scheduled for ${dated}` : ""
    say(`${record.title} #${publicName(board, record.id)}: ${current || "no status"} → ${landed}${later}`)
    return 0
  })
}

export const move = (here: Here, given: Values): Promise<number> =>
  moveTicket(here, {
    ticket: given.text("ticket") ?? "",
    status: given.text("status") ?? "",
    source: given.text("source"),
    at: given.text("at"),
  })

/** « Rebase, resolve and fix » a blocked ticket: the console's button. */
export async function fix(here: Here, given: Values): Promise<number> {
  const record = findTicket(here, given.text("ticket") ?? "")
  if (!record) return 1
  const console = here.console()
  return refusing(async () => {
    await decide(console, record.id, { key: "fix", text: given.text("choice") ?? "", channel: "CLI" })
    const problem = await flushMoves(console)
    if (problem) return refused(problem)
    say(`${record.title} #${publicName(console.board, record.id)}: rebase, resolve and fix — back in ready`)
    return 0
  })
}

const NOW: readonly string[] = ["now", "maintenant", "none", ""]

/** Hold a ticket back until a moment, move that moment, or remove it: its status is left as it is. */
export async function schedule(here: Here, given: Values): Promise<number> {
  const record = findTicket(here, given.text("ticket") ?? "")
  if (!record) return 1
  const when = trim((given.texts("when") ?? []).join(" "))
  const { board, tickets } = here.console()
  return refusing(async () => {
    const { scheduled } = tickets.setScheduled(record.id, NOW.includes(when.toLowerCase()) ? "" : when)
    const said = scheduled ? `scheduled for ${scheduled}` : "no date — it runs as soon as it may"
    say(`${record.title} #${publicName(board, record.id)}: ${said}`)
    return 0
  })
}

/** Comment on a ticket, the way a reply from the console does. */
export async function comment(here: Here, given: Values): Promise<number> {
  const record = findTicket(here, given.text("ticket") ?? "")
  if (!record) return 1
  const console = here.console()
  return refusing(async () => {
    tell(console, record.id, (given.texts("text") ?? []).join(" "))
    say(`commented on ${record.title} #${publicName(console.board, record.id)}`)
    return 0
  })
}

function update(here: Here, ticket: string, fields: TicketFields): number | Promise<number> {
  const record = findTicket(here, ticket)
  if (!record) return 1
  const { board, tickets } = here.console()
  return refusing(async () => {
    const { changed } = tickets.update(record.id, fields)
    say(`${record.title} #${publicName(board, record.id)}: ${changed.join(", ")} changed`)
    return 0
  })
}

/** Write the prompt a ticket runs at each change of its status; nothing clears it. */
export const on = (here: Here, given: Values): number | Promise<number> =>
  update(here, given.text("ticket") ?? "", { on: (given.texts("prompt") ?? []).join(" ") })

const FIELDS = [
  "title", "body", "on", "priority", "model", "effort", "validation", "project", "kind", "subtype", "scheduled", "after",
] as const satisfies (keyof TicketFields)[]

/** Change fields of a ticket: only the options given, an empty one clears its field. */
export function edit(here: Here, given: Values): number | Promise<number> {
  const fields: TicketFields = Object.fromEntries(
    FIELDS.flatMap((name) => {
      const said = given.text(name)
      return said === undefined ? [] : [[name, said]]
    }),
  )
  if (fields.body === "-") fields.body = readFileSync(0, "utf8")
  if (Object.keys(fields).length === 0) {
    complain(`${RED}error:${RESET} nothing to change: give at least one option`)
    return 2
  }
  return update(here, given.text("ticket") ?? "", fields)
}
