/**
 * The sessions held *about* a ticket, beside its own: the answer to a comment, the second look
 * at what is blocked, its « On » prompt — what `replies.py`, `unblocking.py` and
 * `transitions.py` say three times over.
 *
 * They are told of a ticket exactly what its session is — its project, its role, what was said
 * on it — because the one answering is the one that does the work. None is given a worktree:
 * there is nothing to isolate where nothing may be changed, and a folder that stays the same is
 * what lets the next question land in the same conversation.
 */

import { addressOf, type Agent, Invalid, isCode, type Project, publicId, shortId, titleOf } from "@ponos/core"
import { getTicket, type ListedTicket, type TicketRecord, NotFound } from "@ponos/db"

import type { Desk } from "./desk.ts"
import { GitError } from "./git/repository.ts"
import { messagePrompt } from "./prompts/ticket.ts"
import { discussionOf } from "./reports/comments.ts"
import { type CreditDesk, isRefusal } from "./reports/desk.ts"
import { NotStarted } from "./session/outcome.ts"
import type { PaidDesk } from "./session/paid.ts"
import { talkFolder } from "./talks.ts"

export interface AsideDesk extends CreditDesk, PaidDesk, Pick<Desk, "projectOf" | "claimed" | "set"> {
  readonly board: Desk["board"]
  readonly config: Desk["config"]
  readonly ledger: CreditDesk["ledger"]
  readonly masking: PaidDesk["masking"]
  agentOf: (ticket: ListedTicket) => Agent
  bodyOf: (ticket: ListedTicket) => string
  /** What Ponos is told of its workspace, for every session. */
  standing: () => string
  /** Is there less credit left than what is kept in reserve? */
  underReserve: () => Promise<boolean>
}

export interface About {
  project: Project
  agent: Agent
  cwd: string
  prompt: string
}

interface Telling {
  template: string
  /** What it is asked, given the name of the ticket's project. */
  message: (project: string) => string
  thread?: readonly string[]
  /** What it may do with its repository, said after its path. `cwd` is a folder of nobody's. */
  reads: (cwd: string) => string
  /** Whether it runs in the repository itself, rather than in that folder. */
  inside: boolean
}

/** Where such a session runs, and all it is told. */
export async function aboutTicket(desk: AsideDesk, ticket: ListedTicket, telling: Telling): Promise<About> {
  const { inside, message, reads, template, thread = [] } = telling
  const project = await desk.projectOf(ticket)
  const agent = desk.agentOf(ticket)
  const repository = isCode(project) ? project.path : null
  const cwd = (inside && repository) || talkFolder(shortId(ticket.id))
  const prompt = messagePrompt(template, {
    title: titleOf(ticket),
    body: desk.bodyOf(ticket),
    url: addressOf(desk.ledger.page(ticket.id).url, publicId(ticket)),
    where: repository
      ? `Repository: ${repository} — ${reads(cwd)}`
      : `Working directory: ${cwd} — this ticket has no repository.`,
    message: message(project.name),
    thread,
    language: desk.voice.instruction({ reply: true }),
    context: {
      project: project.name,
      standing: desk.standing(),
      brief: project.brief,
      agent,
      comments: discussionOf(desk, ticket),
    },
  })
  return { project, agent, cwd, prompt }
}

/** The ticket as the board has it now; throws `NotFound` for one deleted since. */
export function ticketNow({ board }: Pick<AsideDesk, "board">, id: string): TicketRecord {
  const ticket = getTicket(board, id)
  if (!ticket) throw new NotFound(`no such ticket: ${id}`)
  return ticket
}

/** What may go wrong around one ticket and is said, as opposed to a mistake of ours. */
export function isMishap(error: unknown): error is Error {
  if (isRefusal(error) || error instanceof NotStarted || error instanceof NotFound) return true
  return error instanceof GitError || error instanceof Invalid || (error instanceof Error && "code" in error)
}
