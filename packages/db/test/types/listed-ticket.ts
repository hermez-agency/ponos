/** Compiled by `board.test.ts`, never run: a line that compiles where an error is expected fails it. */

import { type Database, getTicket, type ListedTicket, listTickets, type TicketRecord } from "@ponos/db"

export function read(board: Database, whole: TicketRecord): unknown[] {
  const [listed] = listTickets(board)
  if (!listed) return []
  // @ts-expect-error a list does not read the mission
  const mission: unknown = listed.mission
  // @ts-expect-error nor the result
  const result: unknown = listed.result
  // @ts-expect-error nor the journal
  const journal: unknown = listed.journal
  // @ts-expect-error so that it is not taken for a whole ticket
  const taken: TicketRecord = listed
  const other: ListedTicket = whole
  return [mission, result, journal, taken, other, getTicket(board, listed.id)?.mission]
}
