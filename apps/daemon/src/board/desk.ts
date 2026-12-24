/** What reading the board asks of a run — `board.py`. */

import { isProjectless, isCode, type Kind, kindOf, PROJECTLESS_ID, type Project, workedIn } from "@ponos/core"
import type { TicketRecord } from "@ponos/db"

import type { Desk } from "../desk.ts"
import { GitError } from "../git/repository.ts"
import { NoRepository, type Resolver } from "../projects.ts"
import { isRefusal, type ReportsDesk } from "../reports/desk.ts"

export interface BoardDesk extends Desk, ReportsDesk {
  readonly board: Desk["board"]
  readonly config: Desk["config"]
  readonly voice: Desk["voice"]
  /** Which runner a ticket in progress is with. */
  readonly agentLabel: string
  /** The moment before which nothing is done with that ticket. */
  momentOf: (ticket: TicketRecord) => Promise<Date | null>
  /** Is there less credit left than what is kept in reserve? */
  underReserve: () => Promise<boolean>
  /** Take the browser profiles the ticket needs, all or none; those somebody else holds. */
  takeProfiles: (ticket: TicketRecord, kind: Kind | "") => string[]
}

const NOWHERE = { path: null, github: "", brief: "", note: "", cloned: "" }

/**
 * The ticket's project, or none at all. Never a failure: a conversation about a ticket whose
 * repository has moved is still a conversation.
 */
export async function projectOf(resolver: Pick<Resolver, "resolve">, { project }: TicketRecord): Promise<Project> {
  if (!project || isProjectless(project)) return { ...NOWHERE, name: "", page_id: PROJECTLESS_ID }
  try {
    return await resolver.resolve(project)
  } catch (error) {
    if (!(error instanceof NoRepository || error instanceof GitError || isRefusal(error))) throw error
    return { ...NOWHERE, name: "", page_id: "" }
  }
}

/**
 * The project whose repository this ticket's session works in, or "": what
 * `max_concurrent_per_project` counts. A text or an external action touches no file of it.
 */
export async function inRepository(desk: Pick<Desk, "projectOf">, ticket: TicketRecord): Promise<string> {
  const project = workedIn(await desk.projectOf(ticket), kindOf(ticket.kind))
  return isCode(project) ? project.name : ""
}
