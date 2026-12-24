/** A nameless ticket given a title, on its page first — `preparation.py`. */

import { allowedModel, firstWords, NAMING_TIMEOUT_MINUTES, namedTitle, namingPrompt } from "@ponos/core"
import type { TicketRecord } from "@ponos/db"

import { askShortly, writeColumn } from "./asking.ts"
import type { PreparationDesk } from "./desk.ts"

/**
 * Never a reason to fail a ticket: a session that will not start or says nothing usable
 * leaves its first words as the title. Kept only once the board has taken it, since a branch
 * named after what the board does not show is worse than a ticket with no name.
 */
export async function nameTicket(desk: PreparationDesk, ticket: TicketRecord, body: string): Promise<void> {
  const outcome = await askShortly(desk, ticket, {
    about: "name",
    prompt: namingPrompt(body),
    model: allowedModel(desk.config.runner.model),
    timeoutMinutes: NAMING_TIMEOUT_MINUTES,
    failed: "the ticket could not be named by a session",
  })
  const named = outcome?.ok ? namedTitle(outcome.answer) : ""
  if (outcome && !named) desk.say("  ! the naming session said nothing usable — reading the content")
  const title = named || firstWords(body)
  if (!title) return
  if (!writeColumn(desk, "the title", () => desk.ledger.change(ticket.id, { title }))) return
  ticket.title = title
  desk.say(`  · named “${title}” — the ticket had none of its own`)
}
