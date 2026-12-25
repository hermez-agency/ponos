/**
 * What a card waiting on you offers, and what choosing does — the « deciding » of
 * `web/discussion.py`. What may be offered, and how it is said, is `decisions.ts` of `core`.
 *
 * **Nothing is kept of a decision but the comment and the move**: the comment goes on the
 * thread the runner last spoke in, opened by the line that says where it came from, without
 * which the next run would read its own voice.
 */

import {
  bare,
  type Blockage,
  blockageOf,
  type Choice,
  choiceLabel,
  choiceTold,
  checksState,
  decidingChoices,
  deliveredOf,
  fixesOf,
  flat,
  Invalid,
  isOurs,
  PROPERTIES,
  relayedFrom,
  type Solution,
  STATUS,
  threadsOf,
  trim,
  unblockingChoices,
  Voice,
} from "@ponos/core"
import { type Comment, getTicket, NotFound, preciseStamp, previewShots, RUNNER_NAME, type TicketRecord } from "@ponos/db"

import type { PonosConsole } from "./console.ts"
import type { PullRequestSaid } from "./daemon.ts"

export interface Chosen {
  key: string
  /** Which option, from one, when there are several. */
  number?: number
  text?: string
  model?: string
  /** The sub-tickets of a split. */
  titles?: readonly string[]
  /** The browser profile it was unblocked in, on the machine: said in place of `text`. */
  profile?: string
  /** Who chose, once the console is shared. */
  who?: string
  /** Where it was answered from, when that is not the console: `CLI`. */
  channel?: string
}

interface Waiting {
  ticket: TicketRecord
  column: "blocked" | "review"
  comments: Comment[]
  said: string[]
}

/** A card that waits on somebody: refused for any other. */
function waiting({ board, tickets }: PonosConsole, id: string): Waiting {
  const ticket = getTicket(board, id)
  if (!ticket) throw new NotFound(`no ticket with id ${id}`)
  const column = (Object.keys(STATUS) as (keyof typeof STATUS)[]).find((key) => STATUS[key] === ticket.status) ?? "draft"
  if (column !== "blocked" && column !== "review") {
    throw new Invalid(`only a blocked ticket or one in review waits on a decision, not ${column}`)
  }
  const comments = tickets.ledger.comments(ticket.id)
  return { ticket, column, comments, said: comments.map(({ text }) => text) }
}

function unblocking({ ticket, said }: Waiting): Solution[] {
  return unblockingChoices(blockageOf(said), { cancel: true, code: ticket.block, tried: fixesOf(said) })
}

/** What GitHub says of it now. A daemon that is not there costs the panel its checks, not its choices. */
async function pullRequest({ daemon }: PonosConsole, url: string): Promise<PullRequestSaid> {
  const nothing = { checks: [], files: [] }
  return url ? daemon.pullRequest(url).catch(() => nothing) : nothing
}

/** Why a card waits, and what may be done about it. */
export async function decisionView(console: PonosConsole, id: string) {
  const found = waiting(console, id)
  const { ticket, column, said } = found
  const voice = new Voice(console.config.runner.language)
  const offered = (solutions: Solution[]) => solutions.map((one) => ({ ...one, label: choiceLabel(voice, one) }))
  if (column === "blocked") {
    const { question, ...stopped } = blockageOf(said)
    return {
      id: ticket.id,
      column,
      ...stopped,
      question: question && { ask: question.ask, mode: question.mode, options: question.options },
      model: ticket.model,
      solutions: offered(unblocking(found)),
    }
  }
  const { caveats, facts, summary, pullRequest: named } = deliveredOf(said)
  const url = named || ticket.pull_request
  // Asked when the panel opens, not kept: a check gone green a minute ago is what it is for.
  const { checks, files } = await pullRequest(console, url)
  const state = checks.length > 0 ? checksState(checks) : url ? "unknown" : "none"
  const failing = checks.find(({ bucket }) => bucket === "fail" || bucket === "cancel")
  return {
    id: ticket.id,
    column,
    summary,
    facts,
    pull_request: url,
    checks: { state, link: failing?.link || (url && `${url}/checks`), listed: checks },
    files,
    previews: previewShots(console.state, ticket.id),
    caveats,
    solutions: offered(decidingChoices({ caveats, facts, summary, pullRequest: named }, voice, { checks: state, cancel: true })),
  }
}

/** A ticket a page stopped in a browser profile: what « Unblock on the machine » opens. */
export function stoppedInBrowser(console: PonosConsole, id: string): Blockage {
  const { column, said } = waiting(console, id)
  if (column !== "blocked") throw new Invalid("only a blocked ticket is unblocked on the machine")
  const stopped = blockageOf(said)
  if (stopped.category !== "browser") throw new Invalid("this ticket was not stopped by a page in a browser")
  if (!stopped.profile) throw new Invalid("the block names no browser profile")
  return stopped
}

/** The one chosen among what the ticket offers now, with what it needs. */
function chosenOf(found: Waiting, voice: Voice, { key, number, text, model, titles }: Required<Omit<Chosen, "profile" | "who" | "channel">>): Solution {
  const offered =
    found.column === "blocked"
      ? unblocking(found)
      : // « Fix the CI » is taken without asking GitHub again: the panel had just offered it.
        decidingChoices(deliveredOf(found.said), voice, { checks: "failed", cancel: true })
  const several: readonly string[] = ["option", "caveat"] satisfies Choice[]
  const solution = offered.find((one) => one.key === key && (!several.includes(key) || one.number === number))
  if (!solution) throw new Invalid(`“${key}” is not something this ticket offers`)
  // No loop: it stays blocked on its cause, for somebody to say something else.
  if (solution.spent) throw new Invalid(voice.say("fix-spent", { count: solution.tried ?? 0 }))
  if (solution.needs === "text" && !text) throw new Invalid("this choice needs an instruction")
  if (solution.needs === "model" && !model) throw new Invalid("choose a model")
  if (solution.needs === "titles" && titles.length === 0) throw new Invalid("name at least one ticket")
  return solution
}

/** The thread the runner spoke in last, where an answer to it goes; "" for one of its own. */
export function threadOf(comments: readonly Comment[]): string {
  const spoken = threadsOf(comments).findLast((thread) => {
    return thread.last.discussion && thread.comments.some((comment) => isOurs(comment, RUNNER_NAME))
  })
  return spoken?.last.discussion ?? ""
}

/**
 * Do one of the things the card offers, and say so on the ticket.
 *
 * The comment comes first when the ticket goes back to work: the session the move starts reads
 * it. It comes last when the ticket is filed away, and that move is made at once: a comment
 * under a blocked ticket is an answer, and would wake it before a queued move came.
 */
export async function decide(console: PonosConsole, id: string, given: Chosen) {
  const { config, hub, outbox, tickets, vault, watch } = console
  const found = waiting(console, id)
  const { ticket, column } = found
  const voice = new Voice(config.runner.language)
  const where = given.profile && voice.say("told-unblocked-on-machine", { profile: given.profile })
  const text = vault.masking.mask(trim(where || (given.text ?? "")))
  const model = trim(given.model ?? "")
  const titles = (given.titles ?? []).map((title) => trim(title)).filter(Boolean)
  const chosen = chosenOf(found, voice, { key: given.key, number: given.number ?? 0, text, model, titles })
  if (chosen.key === "model") tickets.ledger.update(ticket.id, { [PROPERTIES.model]: model })
  const { url } = tickets.ledger.page(ticket.id)
  const created =
    chosen.key === "split"
      ? titles.map((title) => {
          // The parts serve what the whole served: its project, and its goal.
          const { goal, project } = ticket
          const body = voice.say("told-split", { title: ticket.title, url })
          return tickets.create({ title, body, project, goal, ready: false }).id
        })
      : []
  const who = flat(given.who ?? "")
  const from = relayedFrom(voice, given.channel || voice.say("relayed-console"), who)
  const told = choiceTold(voice, chosen, text, { model, titles, pullRequest: ticket.pull_request })
  const say = () => {
    tickets.ledger.comment(ticket.id, [from, ...told].join("\n"), threadOf(found.comments))
    hub.publish("talk", { ticket: ticket.id, role: "you", text: told.join("\n"), at: preciseStamp() })
  }
  const status = STATUS[chosen.column]
  let moved: { id: string; status: string; sync?: string } = { id: ticket.id, status }
  if (chosen.column === "ready") {
    say()
    moved = await tickets.setStatus(ticket.id, chosen.column, ticket.status)
  } else {
    if (column === "blocked") outbox.now({ page: ticket.id, status, seen: ticket.status })
    else moved = await tickets.setStatus(ticket.id, chosen.column, ticket.status)
    say()
  }
  watch.nudge()
  return { ...moved, column: chosen.column, told, created: created.map(bare) }
}
