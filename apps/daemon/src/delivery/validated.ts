/**
 * The validated column: carrying out what you have accepted — `delivery.py`.
 *
 * With *Ready*, the only place where moving a ticket sets something off. The ticket says what:
 * one with a pull request has a merge waiting, one with a text a publication. A merge is two
 * `gh` calls and is done where the column is read, so that a pass with every place taken still
 * merges what you validate meanwhile; a publication or a conflict is a session, only named
 * there for the caller to run. A date holds both back: “not before this moment”.
 */

import { firstLine, isCode, workedIn } from "@ponos/core"
import {
  type HistoryEntry,
  listTickets,
  recordOutcome,
  settleBilling,
  StoreError,
  type TicketRecord,
} from "@ponos/db"

import { SETTLING_SECONDS } from "./billing.ts"
import type { DeliveryDesk } from "./desk.ts"
import { type Errands, merge } from "./merge.ts"
import { publish } from "./publish.ts"
import { resolve } from "./resolve.ts"

export interface Held {
  ticket: TicketRecord
  until: Date
}

/** What a reading of the column settled, what it leaves to a session, and what waits for its date. */
export interface Column {
  settled: HistoryEntry[]
  errands: Errands[]
  held: Held[]
}

const hasPullRequest = (ticket: TicketRecord): boolean => ticket.pull_request.startsWith("http")
const soonestFirst = (held: readonly Held[]): Held[] =>
  held.toSorted((one, other) => one.until.getTime() - other.until.getTime())

/**
 * Carry the column out, sessions included, and write what was done into the history. A
 * refusal from the board on the way stops the delivering, and not the pass around it.
 */
export async function deliver(desk: DeliveryDesk): Promise<HistoryEntry[]> {
  let done: HistoryEntry[]
  try {
    const { settled, errands } = await readValidated(desk)
    done = [...settled, ...(await runErrands(desk, errands))]
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    desk.say(`  ! the validated column was not carried out: ${firstLine(error)}`)
    return []
  }
  for (const entry of done) if (entry["status"] !== "dry-run") recordOutcome(desk.board, entry)
  return done
}

/**
 * Read the column once. `taken` is what the caller has already carried out: publishing twice
 * is the one mistake this must not make. A board that will not answer leaves it where it is.
 */
export async function readValidated(desk: DeliveryDesk, taken: ReadonlySet<string> = new Set()): Promise<Column> {
  const column: Column = { settled: [], errands: [], held: [] }
  let validated: TicketRecord[]
  try {
    validated = listTickets(desk.board, { status: "validated" })
  } catch (error) {
    desk.say(`  ! the validated column could not be read: ${firstLine(error)}`)
    return column
  }
  const now = new Date()
  for (const ticket of validated) {
    if (!taken.has(ticket.id)) await take(desk, ticket, column, now)
  }
  column.held = soonestFirst(column.held)
  if (!desk.dryRun) {
    settleBilling(desk.board, new Set(validated.map((one) => one.id)), Date.now() / 1000 - SETTLING_SECONDS)
  }
  return column
}

async function take(desk: DeliveryDesk, ticket: TicketRecord, column: Column, now: Date): Promise<void> {
  const url = ticket.pull_request
  const until = await desk.momentOf(ticket)
  if (until && until > now) {
    column.held.push({ ticket, until })
    // Its comments travel into the publication; one on a pull request is a conversation.
    if (!hasPullRequest(ticket)) desk.claimed.add(ticket.id)
    return
  }
  if (desk.dryRun) {
    const what = hasPullRequest(ticket) ? `merge ${url}` : "publish what it holds"
    desk.say(`  (dry run) ${ticket.title} — validated: would ${what}`)
    column.settled.push({ ticket: ticket.title, id: ticket.id, status: "dry-run" })
    return
  }
  if (hasPullRequest(ticket)) {
    const done = await desk.guarded(ticket, () => merge(desk, ticket, url, column.errands))
    if (done) column.settled.push(done)
    return
  }
  if (await desk.underReserve()) {
    desk.claimed.add(ticket.id)
    return
  }
  // The type decides, as on the way in: a publication of a project with a repository was
  // prepared in its page, and that page is what goes out.
  const project = workedIn(await desk.projectOf(ticket), desk.kindOf(ticket))
  if (isCode(project)) column.settled.push(withoutPullRequest(desk, ticket, project.name))
  else column.errands.push({ ticket, project })
}

/** Nothing to merge and no text to publish: looking for one would be guessing. */
function withoutPullRequest({ voice, fail }: DeliveryDesk, ticket: TicketRecord, project: string): HistoryEntry {
  return fail(ticket, {
    code: "merge.no-pr",
    reason: voice.say("no-pull-request"),
    detail: voice.say("no-pull-request-detail", { project }),
    blocked: true,
    question: voice.say("no-pull-request-question"),
  })
}

/** Every session the column asks for, never more than `max_concurrent` at once. */
async function runErrands(desk: DeliveryDesk, errands: readonly Errands[]): Promise<HistoryEntry[]> {
  const waiting = [...errands]
  const done: HistoryEntry[] = []
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const errand = next
      const entry = await desk.guarded(errand.ticket, () => carryOut(desk, errand))
      if (entry) done.push(entry)
    }
  }
  await Promise.all(Array.from({ length: Math.min(errands.length, Math.max(1, desk.config.runner.max_concurrent)) }, worker))
  return done
}

/**
 * A validated ticket that needs a session. A pull request here can only be one whose merge
 * stopped on a conflict or on its own red checks: `merge` settled every other.
 */
export async function carryOut(desk: DeliveryDesk, { ticket, project }: Errands): Promise<HistoryEntry | null> {
  if (hasPullRequest(ticket)) return resolve(desk, ticket, project, ticket.pull_request)
  const busy = desk.takeProfiles(ticket, "publication")
  if (busy.length > 0) {
    desk.say(`  … ${ticket.title} — waiting: its browser profile ${busy.join(", ")} is in use`)
    return null
  }
  try {
    return await publish(desk, ticket, project)
  } finally {
    desk.releaseProfiles(ticket)
  }
}

/** Validated tickets whose moment has not come, soonest first: the other half of the calendar. */
export async function scheduled(desk: DeliveryDesk): Promise<Held[]> {
  const now = new Date()
  const held: Held[] = []
  for (const ticket of listTickets(desk.board, { status: "validated" })) {
    const until = await desk.momentOf(ticket)
    if (until && until > now) held.push({ ticket, until })
  }
  return soonestFirst(held)
}
