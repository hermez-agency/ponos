/**
 * What every chapter of a run has under its hand — `base.py`.
 *
 * In Python a run is one object, put together out of classes that each add methods to it. A
 * chapter here is handed the run instead: `Desk` is what all of them ask of it, and one that
 * needs more says so in an interface of its own (`DeliveryDesk`). The scheduler is what
 * answers them (PON-876); a test answers with a board and a list.
 */

import type { Project, Question, Voice } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import type { Database, HistoryEntry, ProjectSettings, TicketRecord, TicketValues } from "@ponos/db"

import type { GitHub } from "./github/github.ts"
import type { Outcome } from "./session/outcome.ts"

/** Why a run did not get there. */
export interface Stop {
  /** The cause, from the catalogue of `blocks.ts`. */
  code: string
  reason: string
  detail?: string
  /** It waits for an answer, and is not a failure. */
  blocked?: boolean
  question?: string | Question
  /** Said under the report: the trace, what was kept. */
  note?: string
  /** The session that ended this way: what it cost is written like any other's. */
  outcome?: Outcome
}

export interface Desk {
  readonly board: Database
  readonly config: Config
  readonly settings: ProjectSettings
  readonly voice: Voice
  readonly github: GitHub
  /** Say what would be done, and do none of it. */
  readonly dryRun: boolean
  /** The tickets this run has in hand: nothing else may move or answer them. */
  readonly claimed: Set<string>
  say: (message: string) => void
  /** Write columns of a ticket, and on `ticket` too. */
  set: (ticket: TicketRecord, values: TicketValues) => void
  comment: (ticket: TicketRecord, text: string) => void
  /** End a ticket that did not get there, and say so everywhere. */
  fail: (ticket: TicketRecord, stop: Stop) => HistoryEntry
  /** Something about the runner itself, said everywhere you are reachable. */
  announce: (title: string, body: string) => void
  projectOf: (ticket: TicketRecord) => Promise<Project>
}
