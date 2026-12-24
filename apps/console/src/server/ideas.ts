/**
 * The ideas as a person sorts them — `web/ideas.py`: read, written by hand, kept, thrown away,
 * turned into a ticket, scored.
 *
 * An idea made a ticket goes through `Tickets.create`, as a draft with no model: the road of
 * one typed by hand. One made a ticket before, and taken back since, has its pages already:
 * they are what it becomes again.
 *
 * What takes a session is asked of the daemon. A score comes behind the answer that asked for
 * it, twenty ideas to a call and one pass at a time; with no daemon, each says why it has none.
 */

import {
  allowedModel,
  bare,
  framingBody,
  type Idea,
  IDEA_STATUSES,
  ideaBody,
  ideaScope,
  Invalid,
  round,
  SCORE_BATCH,
  SCORE_CEILING_USD,
  shownIdea,
  trim,
  Voice,
} from "@ponos/core"
import {
  decideIdea,
  editIdea,
  everyIdea,
  getIdea,
  type IdeaAuthor,
  ideasSpent,
  lastDecided,
  listIdeas,
  NotFound,
  scoredIdea,
  scoringIdea,
  unscoredIdeas,
  writeIdea,
} from "@ponos/db"

import { Refusal, text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { signature } from "./signature.ts"

/** How many decisions the history shows: enough to find the one you doubt. */
const HISTORY = 50

type Fields = Readonly<Record<string, unknown>>

/** The ideas a call scores together: those of one scope, a few at a time. */
function calls(waiting: readonly Idea[]): Idea[][] {
  const scopes = Map.groupBy(waiting, ({ project }) => project)
  return [...scopes.values()].flatMap((group) => {
    return Array.from({ length: Math.ceil(group.length / SCORE_BATCH) }, (_, at) => group.slice(at * SCORE_BATCH, (at + 1) * SCORE_BATCH))
  })
}

export class Ideas {
  readonly #console: PonosConsole
  #scoring = false
  /** Asked once: it does not change while the console runs. */
  #person: Promise<IdeaAuthor> | undefined

  constructor(console: PonosConsole) {
    this.#console = console
  }

  get #voice(): Voice {
    return new Voice(this.#console.config.runner.language)
  }

  #publish(project: string, what: Fields): void {
    this.#console.hub.publish("ideas", { project, ...what })
  }

  #signature(): Promise<IdeaAuthor> {
    this.#person ??= signature(this.#console.machine.environment)
    return this.#person
  }

  // -- reading ---------------------------------------------------------------

  /** Those still waiting for a decision in one scope, the last decided, and what finding them cost. */
  proposed(given: string) {
    const { board } = this.#console
    const project = bare(given)
    const { batches, cost } = ideasSpent(board, project)
    const last = lastDecided(board, project)
    const decided = listIdeas(board, project, ["kept", "discarded", "ticket"]).toSorted((one, other) => {
      const [at, its] = [one.decided_at ?? "", other.decided_at ?? ""]
      return at === its ? other.id - one.id : at < its ? 1 : -1
    })
    return {
      scope: ideaScope(project),
      project,
      ideas: listIdeas(board, project).map(shownIdea),
      decided: decided.slice(0, HISTORY).map(shownIdea),
      batches,
      cost_usd: round(cost * 1e6) / 1e6,
      undo: last && shownIdea(last),
    }
  }

  /** Every idea of one scope, or of all for null, and how many stand in each status. */
  every(given: string | null) {
    const project = given === null ? null : bare(given)
    const found = everyIdea(this.#console.board, project)
    const counts = IDEA_STATUSES.map((status) => [status, found.filter((idea) => idea.status === status).length])
    return {
      scope: project === null ? "all" : ideaScope(project),
      project: project ?? "",
      ideas: found.map(shownIdea),
      counts: Object.fromEntries(counts) as Record<string, number>,
    }
  }

  // -- finding ---------------------------------------------------------------

  async find(given: string) {
    const project = bare(given)
    const found = await this.#console.daemon.findIdeas(project)
    this.#publish(project, { batch: found.batch })
    return found
  }

  // -- scoring ---------------------------------------------------------------

  /** How many have no score, and what scoring them may cost at most: said before it starts. */
  unscored(given: string | null) {
    const { board, config } = this.#console
    const waiting = unscoredIdeas(board, given)
    const { length } = calls(waiting)
    return {
      count: waiting.length,
      calls: length,
      ceiling_usd: length * SCORE_CEILING_USD,
      model: allowedModel(config.runner.classify_model),
      running: this.#scoring,
    }
  }

  /** Score all those that have none, behind the answer, which says what was started. */
  scoreAll(given: string | null) {
    if (this.#scoring) throw new Refusal(409, "ideas are already being scored")
    const { board } = this.#console
    const waiting = unscoredIdeas(board, given)
    for (const { id } of waiting) scoringIdea(board, id)
    if (waiting.length > 0) this.#publish(given ?? "", { scoring: waiting.length })
    this.#scoring = true
    const started = this.unscored(given)
    this.#behind(async () => {
      let failures: string[] = []
      try {
        failures = await this.score(waiting)
      } finally {
        this.#scoring = false
      }
      if (failures[0]) this.#publish(given ?? "", { failed: failures[0] })
    })
    return started
  }

  /** Score these, a call after the other; why each that failed did. */
  async score(ideas: readonly Idea[]): Promise<string[]> {
    const { board, daemon } = this.#console
    const failures: string[] = []
    for (const chunk of calls(ideas)) {
      let error: string
      try {
        error = await daemon.scoreIdeas(chunk.map(({ id }) => id))
      } catch (failure) {
        if (!(failure instanceof Refusal)) throw failure
        error = failure.message
        // Nobody wrote it on them: they would say they are being scored until it is too late to be true.
        for (const { id } of chunk) scoredIdea(board, id, null, { error })
      }
      const project = chunk[0]?.project ?? ""
      if (error) {
        this.#console.journal(`ideas: scoring ${chunk.length} of ${project || "the workspace"} failed: ${error}`)
        failures.push(error)
      }
      this.#publish(project, { scored: chunk.length })
    }
    return failures
  }

  /** Nobody waits for it but the list, which is told: what goes wrong goes to the journal. */
  #behind(work: () => Promise<void>): void {
    work().catch((error: unknown) => {
      this.#console.journal("ideas: scoring stopped", error instanceof Error ? error : new Error(String(error)))
    })
  }

  // -- deciding --------------------------------------------------------------

  /** Turn an idea into a draft ticket, or into a project and the ticket that frames it. */
  ticket(id: number) {
    const { board, hub, tickets } = this.#console
    const idea = getIdea(board, id)
    if (idea.status === "ticket") return shownIdea(idea)
    let { created, ticket } = idea
    if (idea.kind === "project") {
      if (!created) {
        const { ledger } = tickets
        created = bare(ledger.create("projects", idea.title))
        if (trim(idea.description)) ledger.append(created, trim(idea.description))
        hub.publish("projects", { saved: created })
      }
      const title = this.#voice.say("idea-frame", { name: idea.title })
      ticket ||= tickets.create({ title, body: framingBody(idea, this.#voice), project: created, ready: false }).id
    } else {
      ticket ||= tickets.create({ title: idea.title, body: ideaBody(idea, this.#voice), project: idea.project, ready: false }).id
    }
    const made = decideIdea(board, id, "ticket", { ticket: bare(ticket), created })
    this.#publish(idea.project, { ticket: id })
    return shownIdea(made)
  }

  /** Keep one for later, or throw it away: it stays known, never to be proposed again. */
  mark(id: number, status: "kept" | "discarded") {
    const { board } = this.#console
    const { project, status: before } = getIdea(board, id)
    if (before === "ticket") throw new Invalid("this idea is a ticket now — make it new again first")
    const marked = decideIdea(board, id, status)
    this.#publish(project, { [status]: id })
    return shownIdea(marked)
  }

  /** Make one new again, whatever was decided. The ticket it became stays on the board. */
  reopen(id: number) {
    const back = decideIdea(this.#console.board, id, "proposed")
    this.#publish(back.project, { reopened: id })
    return shownIdea(back)
  }

  /** Take the last decision back, of one scope or, for null, of all. */
  undo(given: string | null) {
    const { board } = this.#console
    const last = lastDecided(board, given)
    if (!last) throw new NotFound("no decision to take back")
    const back = decideIdea(board, last.id, "proposed")
    this.#publish(last.project, { undone: last.id })
    return { idea: shownIdea(back), was: last.status }
  }

  // -- by hand ---------------------------------------------------------------

  async create({ project: given, title, description, kind, category }: Fields) {
    const { board } = this.#console
    const project = bare(text(given))
    if (project && !this.#console.projects().some(({ id }) => id === project)) throw new NotFound(`no project with id ${project}`)
    const written = {
      project,
      title: text(title),
      description: text(description),
      kind: text(kind) || "ticket",
      category: text(category),
    }
    const idea = writeIdea(board, written, await this.#signature())
    scoringIdea(board, idea.id)
    this.#publish(project, { written: idea.id })
    const shown = shownIdea(getIdea(board, idea.id))
    this.#behind(async () => void (await this.score([idea])))
    return shown
  }

  /** Reword one, signed by whoever did. A category that is not said is left as it was. */
  async edit(id: number, { title, description, category }: Fields) {
    const said = { title: text(title), description: text(description) }
    const words = category === undefined ? said : { ...said, category: text(category) }
    const idea = editIdea(this.#console.board, id, words, await this.#signature())
    this.#publish(idea.project, { edited: id })
    return shownIdea(idea)
  }
}
