/**
 * A ticket written from the console: opened, changed, moved — the writing half of
 * `web/tickets.py`.
 *
 * Everything is checked before anything is written: a refusal leaves the board as it was. A
 * status goes through the outbox, since the card it moves may have been moved elsewhere; the
 * rest is written at once, being values nobody else writes at the same time.
 */

import {
  allowedEffort,
  allowedModel,
  bare,
  givenEffort,
  givenPriority,
  Invalid,
  KINDS,
  type Kind,
  kindOf,
  modelLabel,
  pageTemplate,
  PROPERTIES,
  publicId,
  shortId,
  STATUS,
  subtype as subtypeNamed,
  trim,
  TYPES,
  unprefixed,
  Voice,
  writtenLater,
} from "@ponos/core"
import { consoleUrl } from "@ponos/core/agent"
import {
  beginWatching,
  checkAfter,
  currentPause,
  getTicket,
  launchWorkflow,
  Ledger,
  NotFound,
  release,
  resolveTicket,
  setResult,
  StoreError,
  TicketRefused,
  ticketResultVersions,
  type TicketRecord,
  updateTicket,
  type Writing,
} from "@ponos/db"

import { Refusal } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import type { Launched, StopAction } from "./daemon.ts"
import { orWithout } from "./projects.ts"
import { touching } from "./touches.ts"

const COLUMNS = new Map<string, string>(Object.entries(STATUS))
const FINISHED: readonly string[] = [STATUS.done, STATUS.cancelled]

/** « Tentatives »: what Ponos knows how to do is one, or two side by side. */
function attemptsOf(given: unknown): number {
  const said = trim(String(given ?? ""))
  return /^[+-]?\d+$/.test(said) ? Math.min(Math.max(Number(said), 1), 2) : 1
}

/** What a ticket may say of its validation: "" to inherit, "forced" or "free". */
export function validationOf(given: string): string {
  const word = trim(given).toLowerCase()
  const meant = new Map([["inherit", ""], ["inherited", ""], ["on", "forced"], ["off", "free"]]).get(word) ?? word
  if (meant && meant !== "forced" && meant !== "free") {
    throw new Invalid(`unknown validation “${given}”: inherit, forced or free`)
  }
  return meant
}

const isKind = (kind: string): kind is Kind => KINDS.some((known) => known === kind)

export interface NewTicket {
  title: string
  body?: string
  project?: string
  ready?: boolean
  priority?: unknown
  kind?: string
  model?: string
  effort?: string
  subtype?: string
  on?: string
  goal?: string
  plan?: boolean
  attempts?: unknown
  validation?: string
  scheduled?: string
  after?: readonly string[] | string
  /**
   * A person choosing in the console: the only way a model of Fable or an effort of `max` is
   * written as such. Once written, nobody can tell who wrote the column.
   */
  byHand?: boolean
}

/** What of an existing ticket may be changed at once, by the names the MCP and `ponos edit` give them. */
export interface TicketFields {
  project?: string
  title?: string
  kind?: string
  subtype?: string
  body?: string
  on?: string
  priority?: unknown
  model?: string
  effort?: string
  validation?: string
  scheduled?: string
  after?: readonly string[] | string
}
type TicketField = keyof TicketFields

/** The order they are written in, which is the one they are said back in. */
const WRITTEN_IN_ORDER = [
  "project",
  "title",
  "kind",
  "subtype",
  "body",
  "on",
  "priority",
  "model",
  "effort",
  "validation",
  "scheduled",
  "after",
] as const satisfies TicketField[]
const HELD_WHILE_RUNNING = ["title", "body", "kind", "subtype", "project"] as const satisfies TicketField[]

export class Tickets {
  readonly #console: PonosConsole

  constructor(console: PonosConsole) {
    this.#console = console
  }

  /** The board, written in the language of today's settings. */
  get ledger(): Ledger {
    const { board, vault, config, daemon } = this.#console
    const { language } = config.runner
    return new Ledger(board, { mask: (text) => vault.masking.mask(text), language, console: consoleUrl(config), nudge: () => daemon.wake() })
  }

  #record(id: string): TicketRecord {
    const record = getTicket(this.#console.board, id)
    if (!record) throw new NotFound(`no ticket with id ${id}`)
    return record
  }

  /** The same, for what a ticket that is over has no more use for. */
  #open(id: string, refusal: string): TicketRecord {
    const record = this.#record(id)
    if (FINISHED.includes(record.status)) throw new Invalid(refusal)
    return record
  }

  #write(id: string, values: Readonly<Record<string, Writing>>): void {
    this.ledger.update(id, values)
    this.#console.watch.nudge()
  }

  /** The tickets named, as ids: `PON-36`, an id, a URL — a list, or one string with commas. */
  #awaited(given: readonly string[] | string, own = ""): string[] {
    const { board } = this.#console
    const found = new Set<string>()
    for (const reference of typeof given === "string" ? given.split(",") : given) {
      const text = trim(reference)
      if (!text) continue
      const record = resolveTicket(board, text)
      if (!record) throw new Invalid(`no ticket “${text}” to wait for`)
      if (record.id === bare(own)) throw new Invalid(`${publicId(record) || record.title} cannot wait for itself`)
      found.add(record.id)
    }
    try {
      if (own) checkAfter(board, own, [...found])
    } catch (error) {
      throw error instanceof TicketRefused ? new Invalid(error.message) : error
    }
    return [...found]
  }

  create(given: NewTicket): { id: string; title: string } {
    return touching(this.#console, { kind: "ticket", action: "created", id: ({ id }) => id }, () => this.#create(given))
  }

  #create(given: NewTicket): { id: string; title: string } {
    const { board, watch } = this.#console
    const { byHand = false, ready = true, plan = false, body = "", project = "" } = given
    const title = trim(given.title)
    if (!title) throw new Invalid("a ticket needs a title")
    const kind = trim(given.kind ?? "")
    if (kind && !isKind(kind)) throw new Invalid(`unknown type “${kind}”`)
    const priority = givenPriority(given.priority)
    const under = trim(given.subtype ?? "")
    const subtype = under ? subtypeNamed(under) : null
    if (under && !subtype) throw new Invalid(`unknown sub-type “${under}”`)
    const effort = givenEffort(given.effort)
    const validation = validationOf(given.validation ?? "")
    const scheduled = writtenLater(given.scheduled ?? "")
    const after = this.#awaited(given.after ?? [])
    const [goal, model, on] = [trim(given.goal ?? ""), trim(given.model ?? ""), trim(given.on ?? "")]
    // A sub-type, a plan and attempts are a code ticket's; with no type said, it may turn out to be one.
    const code = kind === "" || kind === "code"
    const attempts = code ? attemptsOf(given.attempts) : 1
    const { ledger } = this
    const shown = unprefixed(title, project ? this.#console.projectName(project) : "")
    // The date and the status in one write: the daemon never sees one without the other.
    const id = ledger.create("tickets", shown, {
      ...(after.length > 0 && { [PROPERTIES.after]: after }),
      ...(scheduled && { [PROPERTIES.due]: scheduled }),
      [PROPERTIES.status]: ready ? STATUS.ready : STATUS.draft,
      ...(project && { [PROPERTIES.project]: [project] }),
      ...(goal && { [PROPERTIES.goal]: [goal] }),
      [PROPERTIES.priority]: priority,
      ...(kind && isKind(kind) && { [PROPERTIES.type]: TYPES[kind] }),
      ...(subtype && code && { [PROPERTIES.subtype]: subtype.option }),
      ...(model && { [PROPERTIES.model]: byHand ? model : allowedModel(model) }),
      ...(effort && { [PROPERTIES.effort]: byHand ? effort : allowedEffort(effort) }),
      ...(on && { [PROPERTIES.on]: on }),
      ...(plan && code && { [PROPERTIES.plan]: true }),
    })
    if (attempts > 1 || validation) updateTicket(board, id, { attempts, validation })
    ledger.append(id, pageTemplate(new Voice(this.#console.config.runner.language), body))
    watch.nudge()
    return { id, title: shown }
  }

  /** Until the ticket is done: read when the validation is decided, one written during its session counts. */
  setValidation(id: string, given: string) {
    const validation = validationOf(given)
    this.#open(id, "a finished ticket's validation can no longer change")
    updateTicket(this.#console.board, id, { validation })
    this.#console.watch.nudge()
    return { id: bare(id), validation }
  }

  /** Hold a ticket back until a moment, move that moment, or let it go now with "". */
  setScheduled(id: string, given: string) {
    this.#open(id, "a finished ticket can no longer be scheduled")
    const scheduled = writtenLater(given)
    this.#write(id, { [PROPERTIES.due]: scheduled })
    // « Launch now » is now, and not at the daemon's next look.
    if (!scheduled) this.#console.daemon.wake()
    return { id: bare(id), scheduled }
  }

  /** Say which tickets this one waits for; none lets it go. */
  setAfter(id: string, given: readonly string[] | string) {
    this.#open(id, "a finished ticket can no longer wait for anything")
    const after = this.#awaited(given, id)
    this.#write(id, { [PROPERTIES.after]: after })
    this.#console.daemon.wake()
    const named = after.map((key) => {
      const record = getTicket(this.#console.board, key)
      return record ? publicId(record) || record.title : key
    })
    return { id: bare(id), after, named }
  }

  /** The prompt a ticket runs at each change of its status; empty removes it. */
  setOn(id: string, given: string) {
    const on = trim(given)
    const { ledger } = this
    ledger.update(id, { [PROPERTIES.on]: on })
    const status = on ? String(ledger.page(id).properties[PROPERTIES.status] ?? "") : ""
    if (status) beginWatching(this.#console.board, id, status)
    return { id: bare(id), on }
  }

  setPriority(id: string, given: unknown) {
    const priority = givenPriority(given)
    this.#write(id, { [PROPERTIES.priority]: priority })
    return { id: bare(id), priority }
  }

  /** From the next session on: the one running keeps its own. */
  setModel(id: string, given: string) {
    const model = trim(given)
    this.#write(id, { [PROPERTIES.model]: model })
    return { id: bare(id), model, model_label: modelLabel(model) }
  }

  setEffort(id: string, given: string) {
    const effort = givenEffort(given)
    this.#write(id, { [PROPERTIES.effort]: effort })
    return { id: bare(id), effort }
  }

  setGoal(id: string, goal: string) {
    return touching(this.#console, { kind: "ticket", action: "modified", id }, () => this.#setGoal(id, goal))
  }

  #setGoal(id: string, goal: string) {
    const key = bare(goal)
    const known = this.#console.pages.query("goals").map((page) => bare(page.id))
    if (goal && !known.includes(key)) throw new NotFound(`no goal with id ${goal}`)
    this.#write(id, { [PROPERTIES.goal]: goal ? [goal] : [] })
    this.#console.hub.publish("goals", { saved: key })
    return { id: bare(id), goal_id: key }
  }

  /** Another project, a name or an id, "" for none; and the ticket run again when asked. */
  setProject(id: string, given: string, ready: boolean) {
    const before = this.#record(id)
    this.#write(id, { [PROPERTIES.project]: trim(given) ? [trim(given)] : [] })
    const { project } = this.#record(id)
    const status = ready ? this.#queue(id, "ready").status : before.status
    return { id: bare(id), project, project_name: this.#console.projectName(project), status }
  }

  /**
   * Change several fields in one gesture: what the MCP's `update_task` and `ponos edit` share. A
   * field left out is not touched, an empty one is cleared. Everything is checked before
   * anything is written; and what a session was given is held while it runs — a project changed
   * under it would send its result nowhere.
   */
  update(id: string, fields: TicketFields, { byHand = false } = {}): { id: string; title: string; changed: string[] } {
    return touching(this.#console, { kind: "ticket", action: "modified", id }, () => this.#update(id, fields, byHand))
  }

  #update(id: string, fields: TicketFields, byHand: boolean): { id: string; title: string; changed: string[] } {
    const given = (Object.keys(fields) as TicketField[]).filter((name) => fields[name] !== undefined)
    if (given.length === 0) throw new Invalid("nothing to change: say at least one field")
    const record = this.#record(id)
    const { board, vault } = this.#console
    const held = HELD_WHILE_RUNNING.filter((name) => given.includes(name))
    if (record.status === STATUS.running && held.length > 0) {
      throw new Invalid(
        `“${record.title}” is in progress: ${held.join(", ")} cannot change while its session runs — ` +
          "pause it first, or change the other fields",
      )
    }
    const { after, body, on, project, scheduled, validation } = fields
    if (FINISHED.includes(record.status) && [validation, scheduled, after].some((one) => one !== undefined)) {
      throw new Invalid("a finished ticket's validation, date and dependencies can no longer change")
    }
    const title = trim(fields.title ?? "")
    if (fields.title !== undefined && !title) throw new Invalid("a ticket needs a title")
    const kind = fields.kind === undefined ? kindOf(record.kind) : trim(fields.kind)
    if (kind && !isKind(kind)) throw new Invalid(`unknown type “${kind}”`)
    const under = trim(fields.subtype ?? "")
    const subtype = under ? subtypeNamed(under) : null
    if (under && !subtype) throw new Invalid(`unknown sub-type “${under}”`)
    if (subtype && kind !== "" && kind !== "code") throw new Invalid("a sub-type belongs to a code ticket")
    if (fields.priority !== undefined) givenPriority(fields.priority)
    const effort = givenEffort(fields.effort)
    if (validation !== undefined) validationOf(validation)
    if (scheduled !== undefined) writtenLater(scheduled)
    if (after !== undefined) this.#awaited(after, id)

    if (project !== undefined) this.setProject(id, project, false)
    const values: Record<string, Writing> = {
      ...(title && { Name: title }),
      ...(fields.kind !== undefined && { [PROPERTIES.type]: kind && isKind(kind) ? TYPES[kind] : "" }),
      ...(fields.subtype !== undefined && { [PROPERTIES.subtype]: subtype?.option ?? "" }),
    }
    if (Object.keys(values).length > 0) this.#write(id, values)
    if (body !== undefined) {
      updateTicket(board, id, { mission: vault.masking.mask(trim(body)) })
      this.#console.watch.nudge()
    }
    if (on !== undefined) this.setOn(id, on)
    if (fields.priority !== undefined) this.setPriority(id, fields.priority)
    const model = trim(fields.model ?? "")
    if (fields.model !== undefined) this.setModel(id, byHand || !model ? model : allowedModel(model))
    if (fields.effort !== undefined) this.setEffort(id, byHand ? effort : allowedEffort(effort))
    if (validation !== undefined) this.setValidation(id, validation)
    if (scheduled !== undefined) this.setScheduled(id, scheduled)
    if (after !== undefined) this.setAfter(id, after)
    return { id: bare(id), title: record.title, changed: WRITTEN_IN_ORDER.filter((name) => given.includes(name)) }
  }

  /**
   * Delete a ticket for good, its throwaway worktrees with it; refused while a session runs.
   * Its pull request, its branch and its repository are not ours to remove. Abandoning one
   * keeps its history on the board: `cancelled` is the move to prefer.
   */
  delete(id: string): Promise<{ id: string; title: string; worktrees: number }> {
    return touching(this.#console, { kind: "ticket", action: "deleted", id }, () => this.#delete(id))
  }

  async #delete(id: string) {
    const { board, daemon, watch } = this.#console
    const { id: ticket, status, title } = this.#record(id)
    const short = shortId(ticket)
    if (status === STATUS.running || this.#console.sessionsNow().some(({ source }) => source === short)) {
      throw new Invalid(
        `a session is running on “${title}”: stop it (move it to paused or cancelled) or wait for it to end, then delete it`,
      )
    }
    release(board, ticket)
    this.ledger.trash(ticket)
    // With no daemon they stay until its own tidying, which takes what no ticket needs.
    const { removed } = await orWithout({ removed: [], kept: [] }, () => daemon.dropWorktrees([short]))
    watch.nudge()
    return { id: ticket, title, worktrees: removed.length }
  }

  /** Retouch what a session delivered: a new version, the earlier ones kept. */
  setResult(id: string, text: string, author: string) {
    const { board, vault, watch } = this.#console
    if (!trim(text)) throw new Invalid("a result cannot be empty")
    this.#record(id)
    setResult(board, id, vault.masking.mask(text), { source: "edit", author })
    watch.nudge()
    const results = ticketResultVersions(board, id).map(({ note: _note, ...version }) => version)
    return { id: bare(id), result: results[0]?.text ?? "", results }
  }

  /** « Run now »: the daemon gives it a free place, or says there is none. Only it runs sessions. */
  async launch(id: string, force: boolean): Promise<Launched> {
    const { daemon, state } = this.#console
    if (currentPause(state)) return { status: "refused", message: "Ponos is paused — resume it first" }
    try {
      return await daemon.launch(bare(id), force)
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      return { status: "refused", message: error.message }
    }
  }

  /**
   * Move a ticket: queued now, on the board a moment later. `seen` is the status its card
   * showed: a ticket that says anything else by then was moved meanwhile, and is left as it is.
   */
  setStatus(id: string, column: string, seen?: string | null) {
    return touching(this.#console, { kind: "ticket", action: "modified", id }, () => this.#setStatus(id, column, seen))
  }

  async #setStatus(id: string, column: string, seen?: string | null) {
    if (!COLUMNS.has(column)) throw new Invalid(`unknown column “${column}”`)
    const shown = seen ?? getTicket(this.#console.board, id)?.status
    // A ticket in progress has a session: writing the status alone would leave it going on.
    if ((column === "paused" || column === "cancelled") && shown === STATUS.running) {
      return this.#stop(id, column)
    }
    return this.#queue(id, column, seen)
  }

  #queue(id: string, column: string, seen?: string | null) {
    const { board, outbox, watch } = this.#console
    const held = getTicket(board, id)
    const status = COLUMNS.get(column) ?? ""
    outbox.put({ page: bare(id), column, status, seen: seen ?? held?.status ?? "", title: held?.title ?? "" })
    watch.nudge()
    return { id, status, sync: "pending" }
  }

  /** A ticket in progress, paused or abandoned: its session ended first, by the daemon that holds it. */
  async #stop(id: string, column: "paused" | "cancelled") {
    const { board, daemon, config } = this.#console
    const { status } = this.#record(id)
    if (status !== STATUS.running) {
      throw new Invalid(`only a ticket in progress can be stopped, not one in “${status}”`)
    }
    const action: StopAction = column === "paused" ? "pause" : "abandon"
    await daemon.stop(bare(id), action)
    release(board, bare(id))
    const said = new Voice(config.runner.language).say(action === "pause" ? "ticket-paused" : "ticket-abandoned")
    try {
      this.ledger.comment(id, said)
    } catch (error) {
      if (!(error instanceof StoreError)) throw error
      // A line of courtesy: the move below is the answer, and does not wait for it.
      this.#console.journal(`${id}: the line was not written`, error)
    }
    return this.#queue(id, column, status)
  }

  /** A workflow launched from a ticket: its mission and its result go to the first node. */
  launchWorkflow(id: string, workflow: string): { id: string; name: string } {
    const { board, vault } = this.#console
    const record = this.#record(id)
    const name = trim(`${publicId(record)} ${record.title}`)
    const parts = [
      ["mission", record.mission],
      ["result", record.result || record.pull_request],
    ] as const
    const given = parts.flatMap(([part, text]): [string, string][] =>
      trim(text) ? [[`${name} — ${part}`, vault.masking.mask(trim(text))]] : [],
    )
    return launchWorkflow(board, workflow, { ticket: record.id, given: given.length > 0 ? given : [[name, record.title]] })
  }
}
