/**
 * What kind of change a code ticket is — `preparation.py`.
 *
 * Written by somebody, taken as written. Otherwise the title's prefix says it for nothing,
 * then the classification that just ran, then a session of its own. A doubt is settled as an
 * improvement and said in the report: it never stops a ticket.
 */

import {
  allowedModel,
  CLASSIFY_TIMEOUT_MINUTES,
  parseSubtype,
  PROPERTIES,
  settleSubtype,
  type Subtype,
  subtype,
  subtypeFromPrefix,
  subtypeOf,
  subtypePrompt,
  SUBTYPES,
  titleOf,
} from "@ponos/core"
import type { TicketRecord } from "@ponos/db"

import { askShortly, writeColumn } from "./asking.ts"
import type { PreparationDesk } from "./desk.ts"

export interface Refined {
  subtype: Subtype | ""
  /** What the ticket's report says of it. */
  note: string
}

const NONE: Refined = { subtype: "", note: "" }

/** The word a sub-type is written with on the board. */
const wordOf = (key: Subtype): string => subtype(key)?.option ?? key

export async function subtypeFor(
  desk: PreparationDesk,
  ticket: TicketRecord,
  body: string,
  classified = "",
): Promise<Refined> {
  const { config, voice } = desk
  if (ticket.subtype) {
    const written = subtypeOf(ticket.subtype)
    if (!written) desk.say(`    · sub-type “${ticket.subtype}” is none of the ${SUBTYPES.length} — left out`)
    return { subtype: written, note: "" }
  }
  const prefixed = subtypeFromPrefix(ticket.title)
  if (prefixed) {
    desk.say(`    · sub-type ${prefixed}, from the title's prefix`)
    writeSubtype(desk, ticket, prefixed)
    return { subtype: prefixed, note: "" }
  }
  if (!config.runner.classify) return NONE
  if (desk.dryRun) {
    desk.say("    (dry run) no sub-type — it would be deduced before it runs")
    return NONE
  }
  const answer = classified || (await askSubtype(desk, ticket, body))
  const guess = parseSubtype(answer)
  const { subtype: key, doubt } = settleSubtype(guess, config.runner.classify_confidence)
  // No answer at all is a session that did not run, not a doubt: the next attempt asks again.
  if (answer) writeSubtype(desk, ticket, key)
  if (doubt) {
    desk.say(`    · sub-type ${key} — in doubt`)
    return { subtype: key, note: voice.say("subtype-doubt", { subtype: wordOf(key), property: PROPERTIES.subtype }) }
  }
  const { confidence, reason } = guess
  desk.say(`    · sub-type ${key} (${confidence}) — ${reason}`)
  const level = voice.say(`confidence-${confidence || "low"}`)
  return { subtype: key, note: voice.say("subtype-guessed", { subtype: wordOf(key), level, reason }) }
}

function writeSubtype(desk: PreparationDesk, ticket: TicketRecord, key: Subtype): void {
  if (writeColumn(desk, "the sub-type", () => desk.ledger.change(ticket.id, { subtype: wordOf(key) }))) {
    ticket.subtype = wordOf(key)
  }
}

async function askSubtype(desk: PreparationDesk, ticket: TicketRecord, body: string): Promise<string> {
  const outcome = await askShortly(desk, ticket, {
    about: "subtype",
    prompt: subtypePrompt(titleOf(ticket), body),
    model: allowedModel(desk.config.runner.classify_model),
    timeoutMinutes: CLASSIFY_TIMEOUT_MINUTES,
    failed: "the sub-type could not be deduced",
  })
  return outcome?.ok ? outcome.answer : ""
}
