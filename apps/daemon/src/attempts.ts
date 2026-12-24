/**
 * A ticket tried twice, side by side — `attempts.py`: the twin made of a ticket that asks for
 * two attempts, once its own session starts. Both are ordinary tickets, on a branch each; what
 * links them is `twin`, which the console compares them by.
 */

import { type Database, type Ledger, type TicketRecord, createTicket, getTicket } from "@ponos/db"

/** The title of the twin just made, "" when none was asked for or it exists already. */
export function secondAttempt(board: Database, ledger: Pick<Ledger, "change">, { id }: Pick<TicketRecord, "id">): string {
  const ticket = getTicket(board, id)
  if (!ticket || ticket.attempts < 2 || ticket.twin) return ""
  const { after, effort, goal, kind, mission, model, on_change, plan_first, priority } = ticket
  const { project, role, scheduled, subtype, validation } = ticket
  const twin = createTicket(board, `${ticket.title} (tentative 2)`, {
    ...{ after, effort, goal, kind, mission, model, on_change, plan_first, priority },
    ...{ project, role, scheduled, subtype, validation },
    status: "ready",
    attempts: 1,
    twin: ticket.id,
  })
  ledger.change(ticket.id, { twin: twin.id })
  return twin.title
}
