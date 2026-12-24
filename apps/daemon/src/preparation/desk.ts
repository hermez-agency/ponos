/** What preparing a ticket asks of a run, beyond what writing on it does — `preparation.py`. */

import type { Goal, Kind, Subtype } from "@ponos/core"
import type { Fork, TicketRecord } from "@ponos/db"

import type { AccessDesk } from "../access.ts"
import type { Desk } from "../desk.ts"
import type { Resolver } from "../projects.ts"
import type { CreditDesk } from "../reports/desk.ts"
import type { Job } from "../session/outcome.ts"
import type { PaidDesk } from "../session/paid.ts"

export interface PreparationDesk extends CreditDesk, PaidDesk, AccessDesk {
  readonly ledger: CreditDesk["ledger"]
  readonly masking: PaidDesk["masking"]
  readonly config: Desk["config"]
  readonly settings: Desk["settings"]
  readonly resolver: Pick<Resolver, "resolve" | "declares">
  /** Which runner a ticket in progress is with. */
  readonly agentLabel: string
  /** Take the browser profiles the ticket needs, all or none; those somebody else holds. */
  takeProfiles: (ticket: TicketRecord, kind: Kind) => string[]
  goalOf: (ticket: TicketRecord) => Goal
  /** The title of the twin a ticket asked for in two attempts is given once it starts, "" for none. */
  secondAttempt: (ticket: TicketRecord) => string
}

/** A job with every decision taken that a session needs before it can be started. */
export interface PreparedJob extends Job {
  kind: Kind | ""
  subtype: Subtype | ""
  /** The repository it is not worked in but may read, when its type took it off one. */
  reference: string | null
  goal: Goal
  /** `session` is a conversation to carry on, rather than one to open. */
  resume: boolean
  /** The step of an earlier run its session starts from. */
  fork: Fork | null
  /** `propose` for a session that only plans, `carry` for one that carries out an approved plan. */
  planning: "" | "propose" | "carry"
  /** The plan it amends, or carries out. */
  plan: string
  /** What approved it. */
  answer: string
  /** `model` was chosen by the runner; `escalated`, one level up from a run that failed. */
  chosen: boolean
  escalated: boolean
}
