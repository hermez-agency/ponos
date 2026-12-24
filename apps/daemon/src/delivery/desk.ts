/** What delivering asks of a run, beyond what every chapter does — `base.py`. */

import { randomUUID } from "node:crypto"

import { type Agent, type Kind, type Project, shortId, type Verdict } from "@ponos/core"
import { type HistoryEntry, logFile, stateDir, type TicketRecord } from "@ponos/db"

import type { Desk } from "../desk.ts"
import type { Job, Outcome } from "../session/outcome.ts"
import type { MergeLine } from "./line.ts"

/** What a session of a validated ticket is started for: each has its own prompt. */
export type Errand = "publication" | "resolve" | "repair"

export interface DeliveryDesk extends Desk {
  /** One for as long as the runner lives: see `line.ts`. */
  readonly line: MergeLine
  /** Which runner a ticket in progress is with. */
  readonly agentLabel: string
  /** Is there less credit left than what is kept in reserve? No session starts then. */
  underReserve: () => Promise<boolean>
  /** The moment before which nothing is done with that ticket. */
  momentOf: (ticket: TicketRecord) => Promise<Date | null>
  /** The ticket's text as a session reads it; `done` adds what was done of it. */
  bodyOf: (ticket: TicketRecord, options?: { done: boolean }) => string
  agentOf: (ticket: TicketRecord) => Agent
  discussionOf: (ticket: TicketRecord) => string[]
  kindOf: (ticket: TicketRecord) => Kind | ""
  kindName: (kind: Kind) => string
  /** What the ticket's Session column says of that session. */
  sessionValue: (session: string, home: string) => string
  /** Take the browser profiles the ticket needs, all or none; those somebody else holds. */
  takeProfiles: (ticket: TicketRecord, kind: Kind) => string[]
  releaseProfiles: (ticket: Pick<TicketRecord, "id">) => void
  /** Start a session and follow it to its end; throws `NotStarted` when it could not begin. */
  runSession: (job: Job, errand: Errand, detail?: string) => Promise<Outcome>
  /** Did it stop for want of credit, rather than on the work? */
  outOfCredit: (outcome: Outcome) => boolean
  /** Put the ticket back in that column, to be taken up again once there is credit. */
  requeue: (ticket: TicketRecord, status: string, outcome: Outcome) => HistoryEntry
  /** The same after a cut of the network; null when it was no cut, or one too many. */
  networkRetry: (ticket: TicketRecord, status: string, outcome: Outcome, home: string) => HistoryEntry | null
  /** Where the session is filed, said under a report. */
  filed: (job: Job, outcome: Outcome, ...rest: string[]) => string
  whyStopped: (outcome: Outcome, code: string) => { code: string; reason: string; detail: string }
  /** What the session committed in the project's clone since, which no pull request carries. */
  keptCommits: (job: Job, since: Date) => Promise<string>
  /** One moment of a ticket, said everywhere it is worth saying. */
  tell: (ticket: TicketRecord, told: { event: string; verdict: Verdict; body: string; project: string; summary: string }) => void
  /** Do that ticket's work so that whatever it throws is that ticket's failure alone. */
  guarded: (ticket: TicketRecord, work: () => Promise<HistoryEntry | null>) => Promise<HistoryEntry | null>
}

/** A session of its own for a validated ticket, in that folder. */
export function errandJob(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  project: Project,
  given: Pick<Job, "workdir"> & Partial<Job>,
): Job {
  return {
    ticket,
    project,
    branch: "",
    base: "",
    body: "",
    session: randomUUID(),
    log: logFile(stateDir(), shortId(ticket.id)),
    sessionHome: "",
    model: ticket.model,
    effort: ticket.effort,
    agent: desk.agentOf(ticket),
    comments: desk.discussionOf(ticket),
    notes: [],
    delivers: true,
    secrets: {},
    workers: 0,
    review: "",
    ...given,
  }
}
