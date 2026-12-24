import { firstLine } from "@ponos/core"
import { StoreError, type TicketRecord } from "@ponos/db"

import type { Outcome } from "../session/outcome.ts"
import type { DeliveryDesk } from "./desk.ts"

const rounded = (value: number, digits: number): number => Number(value.toFixed(digits))

/** What a run took, for the columns that say it: no cost is written for a subscription. */
export function measures({ seconds, cost }: Outcome): { duration: number; cost?: number } {
  return { duration: rounded(seconds / 60, 1), ...(cost ? { cost: rounded(cost, 3) } : {}) }
}

/** The price of a session sent after a merge, added to what the ticket had already cost. */
export function addCost(desk: DeliveryDesk, ticket: TicketRecord, { cost }: Outcome): void {
  if (!cost || desk.dryRun) return
  try {
    desk.set(ticket, { cost: rounded(ticket.cost + cost, 3) })
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    desk.say(`    ! the cost could not be written: ${firstLine(error)}`)
  }
}
