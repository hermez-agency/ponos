/**
 * What a ticket waits for before it may start: those it comes after — `dependencies.py`.
 *
 * Done, or validated: the person has said yes, and what is left, a merge, is the runner's. One
 * reading for the pass that would claim the ticket and the console that draws its card, so that
 * a card never says “waiting” for a ticket the runner would take. One that is gone holds nothing
 * back: it can never be done, and a ticket held forever by a page nobody can see is worse than
 * one started a little early.
 */

import { publicId, STATUS } from "@ponos/core"

import type { TicketRecord } from "./tickets.ts"

export const FINISHED: readonly string[] = [STATUS.done, STATUS.validated]

/** The tickets that one comes after and that are not finished, in the order they are named. */
export function unmet(
  { id, after }: Pick<TicketRecord, "id" | "after">,
  lookup: (id: string) => TicketRecord | null,
): TicketRecord[] {
  return after
    .filter((key) => key !== id)
    .map(lookup)
    .filter((other) => other !== null)
    .filter((other) => !FINISHED.includes(other.status))
}

/** Those that were cancelled, and so will never finish: only a person can say what comes next. */
export function givenUp(waited: readonly TicketRecord[]): TicketRecord[] {
  return waited.filter(({ status }) => status === STATUS.cancelled)
}

/** As a card and a journal name them: `PON-36`, else the title. */
export function namedTickets(tickets: readonly TicketRecord[]): string {
  return tickets.map((ticket) => publicId(ticket) || ticket.title || ticket.id.slice(0, 8)).join(", ")
}
