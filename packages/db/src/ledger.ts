/**
 * The board as the rest of the runner reads and writes it: tickets and pages behind one
 * door — `ledger.py`.
 *
 * A ticket is a row of `tickets`, a page anything else; both come out as a `Page`, and a
 * caller writes the board's columns by name whichever it holds.
 *
 * **The three parts of a ticket's page are three columns.** A body read is the mission,
 * the result and the journal under their headings; a body written is cut again at the same
 * headings, and gives back the mission and the journal — a result is only ever a new
 * version (`setResult`).
 */

import {
  bare,
  every,
  kindOf,
  type Property,
  PROPERTIES,
  publicId,
  parseTimestamp,
  resolveProject,
  said,
  splitPage,
  STATUS,
  trim,
  trimEnd,
  TYPES,
  UnknownProject,
  Voice,
} from "@ponos/core"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { unmet } from "./dependencies.ts"
import {
  type Collection,
  type Comment,
  kept,
  Missing,
  type NewPicture,
  options,
  type Page,
  paragraphs,
  type PictureSlot,
  type PropertyValue,
  SHAPE,
  StoreError,
  type Workspace,
  type Writing,
} from "./page.ts"
import { Pages, RUNNER_NAME, withSection } from "./pages.ts"
import {
  commentTicket,
  countTickets,
  createTicket,
  deleteTicket,
  getTicket,
  type ListedTicket,
  listResults,
  ticketDiscussion,
  type TicketRecord,
  type TicketValues,
  updateTicket,
} from "./tickets.ts"

/** The ticket's column each column of the board is kept in, where the two names differ. */
const RENAMED = { type: "kind", on: "on_change", due: "scheduled", plan: "plan_first" } as const

/** No column of the board is one of the long texts: those are the parts of a ticket's page. */
type Column = keyof TicketValues & keyof ListedTicket

/** (column of the board, column of the ticket), by the board's name. */
const COLUMNS = new Map(
  (Object.keys(PROPERTIES) as Property[])
    .filter((key) => PROPERTIES[key] in SHAPE.tickets)
    .map((key) => {
      const column = key in RENAMED ? RENAMED[key as keyof typeof RENAMED] : key
      return [PROPERTIES[key], column as Column]
    }),
)

/** Whether a ticket has a moment still ahead of it, or one it comes after unfinished. One gone holds nothing. */
export function waits(board: Database, record: ListedTicket, now = new Date()): boolean {
  const moment = parseTimestamp(record.scheduled, "local")
  if (moment && moment > now) return true
  return unmet(record, (key) => getTicket(board, key)).length > 0
}

export interface LedgerOptions {
  /** The vault's: what is written on the board holds no key. */
  mask: (text: string) => string
  /** The runner's language, which the headings of a ticket's page are written in. */
  language?: string
  /** Where the console answers: a ticket's address is there. */
  console?: string
  /** A ticket was just made ready or validated: tell the daemon now, not at its next look. */
  nudge?: () => void
}

export class Ledger {
  readonly pages: Pages
  readonly #board: Database
  readonly #words: Voice
  readonly #console: string
  readonly #mask: (text: string) => string
  readonly #nudged: () => void

  constructor(board: Database, { mask, language = "", console = "", nudge = () => {} }: LedgerOptions) {
    this.pages = new Pages(board, mask)
    this.#board = board
    this.#words = new Voice(language)
    this.#console = trimEnd(console, "/")
    this.#mask = mask
    this.#nudged = nudge
  }

  // -- reading -------------------------------------------------------------

  options(collection: Collection, name: string): string[] {
    return collection === "tickets" ? options(name) : this.pages.options(collection, name)
  }

  query(collection: Collection, where: (page: Page) => boolean = () => true): Page[] {
    if (collection !== "tickets") return this.pages.query(collection, where)
    return listResults(this.#board)
      .map((record) => this.#page(record))
      .filter(where)
  }

  /** How many tickets there are, none of them read. */
  count(): number {
    return countTickets(this.#board)
  }

  page(id: string): Page {
    const record = getTicket(this.#board, id)
    return record ? this.#page(record) : this.pages.page(id)
  }

  text(id: string): string {
    const record = getTicket(this.#board, id)
    return record ? this.#body(record) : this.pages.text(id)
  }

  comments(id: string): Comment[] {
    if (!getTicket(this.#board, id)) return this.pages.comments(id)
    return ticketDiscussion(this.#board, id).map(({ id: number, text, at, author, discussion }) => {
      return { id: String(number), text, at, author, discussion }
    })
  }

  workspace(): Workspace {
    return this.pages.workspace()
  }

  // -- writing -------------------------------------------------------------

  create(collection: Collection, title: string, values: Readonly<Record<string, Writing>> = {}): string {
    if (collection !== "tickets") return this.pages.create(collection, title, values)
    const row = this.#row(values)
    const made = createTicket(this.#board, this.#mask(trim(title)), row)
    this.#settle(made.id, row)
    return made.id
  }

  update(id: string, values: Readonly<Record<string, Writing>>): void {
    const record = getTicket(this.#board, id)
    if (!record) return this.pages.update(id, values)
    this.change(record.id, this.#row(values))
  }

  /** The same for a ticket, by the columns of its row; throws for one that is not here. */
  change(id: string, values: TicketValues): void {
    const changed = updateTicket(this.#board, id, values)
    if (!changed) throw new Missing(`no ticket ${id}`)
    this.#settle(changed.id, values)
  }

  /**
   * A ready ticket whose moment has not come is put in the waiting column instead, and
   * one whose date or last dependency was taken away is ready now. Here, where every
   * writer writes, so that a ready ticket is one the runner may take. A ticket somebody
   * moved to waiting themselves is the daemon's to let go of.
   */
  #settle(id: string, row: TicketValues): void {
    let status = row.status
    if (row.status !== undefined || row.scheduled !== undefined || row.after !== undefined) {
      const record = getTicket(this.#board, id)
      if (record?.status === STATUS.ready && waits(this.#board, record)) status = STATUS.waiting
      if (record?.status === STATUS.waiting && row.status === undefined && !waits(this.#board, record)) {
        status = STATUS.ready
      }
      if (status !== undefined && status !== record?.status) updateTicket(this.#board, id, { status })
    }
    if (status === STATUS.ready || status === STATUS.validated) this.#nudged()
  }

  append(id: string, markdown: string): number {
    return this.#rewrite(id, markdown, (body) => `${body}\n\n${trim(markdown)}`) ?? this.pages.append(id, markdown)
  }

  replace(id: string, markdown: string): number {
    return this.#rewrite(id, markdown, () => markdown) ?? this.pages.replace(id, markdown)
  }

  /** Make a page end on `markdown`, in place of its part headed by one of `titles`. */
  replaceSection(id: string, titles: readonly string[], markdown: string): number {
    const change = (body: string) => withSection(body, titles, markdown)
    return this.#rewrite(id, markdown, change) ?? this.pages.replaceSection(id, titles, markdown)
  }

  comment(id: string, text: string, discussion = ""): void {
    if (!getTicket(this.#board, id)) return this.pages.comment(id, text, discussion)
    commentTicket(this.#board, id, this.#mask(text), { author: RUNNER_NAME, discussion })
  }

  /** A ticket goes for good; another page is flagged, and can be taken back. */
  trash(id: string): void {
    if (!deleteTicket(this.#board, id)) this.pages.trash(id)
  }

  setPicture(id: string, slot: PictureSlot, picture: NewPicture): Page {
    if (getTicket(this.#board, id)) throw new StoreError("a ticket carries no picture")
    return this.pages.setPicture(id, slot, picture)
  }

  // -- tickets as pages ----------------------------------------------------

  #page(record: ListedTicket & Pick<TicketRecord, "result">): Page {
    const properties: Record<string, PropertyValue> = { Name: record.title }
    for (const [name, column] of COLUMNS) {
      const kind = SHAPE.tickets[name] ?? "rich_text"
      let value: Writing = record[column]
      if (column === "kind") value = TYPES[record.kind as keyof typeof TYPES] ?? ""
      if (column === "cost" || column === "duration") value ||= null
      if (value === "" && (kind === "select" || kind === "date")) continue
      const held = kept(kind, value)
      if (held !== undefined) properties[name] = held
    }
    return {
      id: record.id,
      url: this.#console ? `${this.#console}/tickets/${record.id}` : `ponos://ticket/${record.id}`,
      title: record.title,
      properties,
      created: record.created_at,
      edited: record.edited_at,
      collection: "tickets",
      public_id: publicId(record),
      result: record.result,
      cover: null,
      icon: null,
    }
  }

  /** The columns a caller writes, as the ticket's. One the ticket has no use for is left out. */
  #row(values: Readonly<Record<string, Writing>>): TicketValues {
    const row: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(values)) {
      const column = name === "Name" ? "title" : COLUMNS.get(name as never)
      if (column) row[column] = this.#cell(column, value)
    }
    return row as TicketValues
  }

  #cell(column: keyof TicketValues, value: Writing): unknown {
    const several = Array.isArray(value) ? value : [value]
    switch (column) {
      case "title":
        return trim(said(value))
      case "after":
        return value ? several.map((one) => bare(String(one))) : []
      case "project":
        return this.#project(value)
      case "role":
      case "goal":
        return bare(said(several.find(Boolean)))
      case "kind":
        return kindOf(value)
      case "priority":
        return value ?? 50
      case "cost":
      case "duration":
        return value ?? 0
      case "waiting":
      case "plan_first":
        return Boolean(value)
      default:
        return value instanceof Date ? stamp(value) : String(value ?? "")
    }
  }

  /** The project id a ticket keeps, from a name or an id. */
  #project(value: Writing): string {
    try {
      return resolveProject(
        value,
        () => this.pages.query("projects"),
        (given, known) => this.#words.say("project-unknown", { given, known: known.join(", ") || "—" }),
      )
    } catch (error) {
      if (error instanceof UnknownProject) throw new StoreError(error.message, { cause: error })
      throw error
    }
  }

  #body({ mission, result, journal }: TicketRecord): string {
    const parts = [`## ${this.#words.say("page-mission")}\n\n${trim(mission)}`]
    if (trim(result)) parts.push(`## ${this.#words.say("page-result-heading")}\n\n${trim(result)}`)
    if (trim(journal)) parts.push(`## ${this.#words.say("page-done")}\n\n${trim(journal)}`)
    return parts.join("\n\n")
  }

  /** Cut a whole page back into its parts, and keep the mission and the journal; null for no ticket. */
  #rewrite(id: string, markdown: string, change: (body: string) => string): number | null {
    const record = getTicket(this.#board, id)
    if (!record) return null
    const { mission, done } = splitPage(this.#mask(change(this.#body(record))))
    const empty = every("page-done-empty").includes(trim(trim(trim(done), "*")))
    updateTicket(this.#board, id, { mission, journal: empty ? "" : done })
    return paragraphs(markdown)
  }
}
