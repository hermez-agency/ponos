/**
 * The columns of a ticket a run fills in, the status above all — `reports.py`.
 *
 * The status says whether a ticket is taken, finished or waiting for somebody; the others are
 * commentary. So a write the board refuses is tried again with the status alone.
 *
 * **A session lasts minutes, and the board is yours meanwhile.** A ticket you closed or put
 * back in ready is read again before its status is written, and yours is left alone.
 */

import { STATUS, titleOf, trim } from "@ponos/core"
import {
  enter,
  getTicket,
  leave,
  quietly,
  setResult,
  type TicketRecord,
  type TicketValues,
  writeBoardJournal,
} from "@ponos/db"

import { deepLink } from "../session/link.ts"
import { isRefusal, type ReportsDesk } from "./desk.ts"

/** `newSession` draws a UUID. Matched, since a cell somebody typed into must not become a `--resume`. */
const SESSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/**
 * Write columns of a ticket, and on `ticket` too. When somebody moved it meanwhile the status
 * is left out and the rest still written: it describes work that was done.
 */
export function setColumns(desk: ReportsDesk, ticket: TicketRecord, values: TicketValues): void {
  if (desk.dryRun) return
  if (values.status === undefined || isStill(desk, ticket, values.status)) return write(desk, ticket, values)
  const rest = Object.fromEntries(Object.entries(values).filter(([name]) => name !== "status"))
  if (Object.keys(rest).length > 0) write(desk, ticket, rest)
}

/**
 * Take a ticket, and say whether it took. A claim comes before any work: a ticket moved while
 * it was being prepared is not run at all, nor signed with a session it never had, so a status
 * somebody else wrote refuses the whole write.
 */
export function claimTicket(
  desk: ReportsDesk,
  ticket: TicketRecord,
  values: TicketValues & { status: string },
): boolean {
  if (desk.dryRun) return true
  if (!isStill(desk, ticket, values.status)) return false
  write(desk, ticket, values)
  return true
}

function write({ board, ledger, say }: ReportsDesk, ticket: TicketRecord, given: TicketValues): void {
  const { status } = given
  // On whatever write moves it, so that no road out of blocked has to remember its cause.
  const unblocked = status !== undefined && status !== STATUS.blocked && ticket.block !== ""
  let values = unblocked ? { block: "", ...given } : given
  try {
    ledger.change(ticket.id, values)
  } catch (error) {
    if (!isRefusal(error) || status === undefined) throw error
    say(`    ! the board refused some properties (${error.message}) — writing the status alone`)
    values = { status }
    ledger.change(ticket.id, values)
  }
  Object.assign(ticket, values)
  if (status === undefined) return
  if (status === STATUS.running) enter(board, ticket.id, "starting")
  else leave(board, ticket.id)
}

/** Is the ticket still in the column this run last saw it in? One that cannot be read is written as ever. */
function isStill({ board, say }: ReportsDesk, ticket: TicketRecord, target: string): boolean {
  const known = ticket.status
  const found = quietly(null, () => getTicket(board, ticket.id))?.status
  if (found === undefined || found === known || found === target) return true
  ticket.status = found
  say(`    ! ${titleOf(ticket)} — moved to ${found} on the board during the run; ${target} is not written over it`)
  const detail =
    `the runner would have written ${target}, but the page says ${found} ` +
    `(it said ${known} when the runner last read it); not overwritten`
  writeBoardJournal(board, [{ what: "conflict", collection: "tickets", page: ticket.id, title: titleOf(ticket), detail }])
  return false
}

/** A new version of the ticket's result, written by its session; whether one was kept. */
export function writeResult(
  { board, dryRun, masking, say }: ReportsDesk,
  ticket: TicketRecord,
  text: string,
  { strict = false } = {},
): boolean {
  if (dryRun || !trim(text)) return false
  try {
    return setResult(board, ticket.id, masking.mask(text), { source: "session" }) !== null
  } catch (error) {
    // Commentary, unless it is the deliverable: the error is then the caller's.
    if (strict || !isRefusal(error)) throw error
    say(`    ! ${titleOf(ticket)}: its result was not written: ${error.message}`)
    return false
  }
}

/** What the Session column says of a session: the link that opens it where it was run. */
export function sessionValue({ config }: Pick<ReportsDesk, "config">, session: string, home: string): string {
  return deepLink(session, home || config.runner.workspace_root, config.runner.session_host)
}

/**
 * The session to carry on for this ticket, "" for none. Only one that waits for credit has
 * any: everywhere else the column holds a conversation that ended and was reported on, and
 * resuming it would have the agent argue with its own verdict.
 */
export function carriedSession(ticket: TicketRecord): string {
  if (!ticket.waiting) return ""
  const written = trim(ticket.session)
  const link = written.includes("://")
  const session = link ? (written.split("?")[0]?.replace(/\/+$/, "").split("/").at(-1) ?? "") : written
  return SESSION.test(session) ? session : ""
}
