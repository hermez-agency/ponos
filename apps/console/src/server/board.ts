/**
 * The board as the page draws it: every ticket read as a card, column by column — the
 * reading half of `web/tickets.py`, and what of `web/board.py` a card wears.
 *
 * `ponos.db` is read whole each time: the windows, the drift and the copy kept on disk of a
 * board that was once across a network have nothing left to do. What a card says that is not
 * in its row — why it stopped, its checks, how long it ran — is asked of the database once
 * for all the cards, never per card.
 */

import { createHash } from "node:crypto"
import { statSync } from "node:fs"
import { fileURLToPath } from "node:url"

import {
  bare,
  DEFAULT_PRIORITY,
  describeBlock,
  describeSubtype,
  EFFORTS,
  estimateTicket,
  excerpt,
  KINDS,
  kindOf,
  knownBlock,
  knownEffort,
  minuteStamp,
  MODEL_FAMILIES,
  modelLabel,
  paidTickets,
  parseTimestamp,
  priorityScore,
  PROPERTIES,
  type Property,
  shortId,
  sortableTimestamp,
  STATUS,
  subtypeFromPrefix,
  subtypeOf,
  SUBTYPES,
  trim,
  TYPES,
  workTime,
} from "@ponos/core"
import {
  boardConflicts,
  causes,
  ciCard,
  ciRows,
  currentPause,
  currentPhases,
  endedRuns,
  getTicket,
  heldReasons,
  type JournalLine,
  type Page,
  quietly,
  read,
  reworkCounts,
  scheduler,
  spans,
  waitedUntil,
  writeBoardJournal,
} from "@ponos/db"

import type { PonosConsole } from "./console.ts"
import type { Move } from "./outbox.ts"
import type { BoardShown, BoardSource, BoardTicket } from "./watch.ts"

/** The columns in the order they are read. A ticket under none of them is a draft, so it is never hidden. */
const COLUMNS = [
  "draft",
  "waiting",
  "ready",
  "running",
  "blocked",
  "paused",
  "review",
  "validated",
  "done",
  "cancelled",
] as const satisfies (keyof typeof STATUS)[]
type Column = (typeof COLUMNS)[number]

/** A closed column answers its latest tickets, unless asked for all of them. */
const CLOSED: readonly string[] = ["done", "cancelled"] satisfies Column[]
const CLOSED_SHOWN = 50

/** The statuses a ticket waited for counts as finished in: once validated, a merge is all that is left. */
const FINISHED: readonly string[] = [STATUS.done, STATUS.validated]
const ACTIVE_GOAL = ["", "actif", "active", "en cours"]

const columnOf = (status: string): Column => COLUMNS.find((key) => STATUS[key] === status) ?? "draft"

const cell = (page: Page, name: Property) => read(page, PROPERTIES[name])
const word = (page: Page, name: Property) => String(cell(page, name) ?? "")
const statusOf = (page: Page) => word(page, "status")

/** The pages a relation names, as bare ids. */
function related(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.map((one) => bare(String(one))).filter(Boolean))] : []
}

/** The first of these columns that is filled: a project's or a goal's are named by hand. */
function first(page: Page, ...names: string[]) {
  return names.map((name) => read(page, name)).find((value) => value !== null && value !== "" && String(value) !== "")
}

// -- what a card points at ------------------------------------------------------

function modified(url: string): string {
  try {
    return String(statSync(fileURLToPath(url), { bigint: true }).mtimeNs)
  } catch {
    return ""
  }
}

/** A project's icon at the console's own address, whose version changes whenever the picture may have. */
function iconOf({ id, icon, edited }: Page): Record<string, unknown> {
  if (!icon) return { kind: "" }
  if ("emoji" in icon) return { kind: "emoji", emoji: icon.emoji }
  const { url } = icon
  const local = url.startsWith("file:")
  const seen = `${local ? "local" : "external"}:${url}|${edited}|${local ? modified(url) : ""}`
  const version = createHash("sha256").update(seen).digest("hex").slice(0, 16)
  return { kind: "image", ...(!local && { url }), src: `/api/projects/${bare(id)}/image/icon?v=${version}` }
}

/** The projects by bare id, as a card names one. A page that names a repository or a folder is code. */
function projectIndex(pages: readonly Page[]) {
  return new Map(
    pages.map((page) => {
      const code = first(page, "Repository", "repository", "github", "repo", "Path", "path") !== undefined
      const project = { name: page.title || "(untitled project)", kind: code ? "code" : "document", icon: iconOf(page) }
      return [bare(page.id), { id: bare(page.id), ...project }]
    }),
  )
}

/** The goals by bare id: a card names its own, and a new ticket is offered those still pursued. */
export function goalIndex(pages: readonly Page[]) {
  return new Map(
    pages
      .filter((page) => page.title)
      .map((page) => {
        const status = String(first(page, "Statut", "Status", "statut") ?? "")
        const active = ACTIVE_GOAL.includes(trim(status).toLowerCase())
        const projects = related(first(page, "Projets", "Projects", "Projet", "Project"))
        return [bare(page.id), { id: bare(page.id), name: page.title, active, projects }]
      }),
  )
}

// -- one card --------------------------------------------------------------------

/** The session a cell holds: its bare id, or the address that ends on it. */
function sessionId(cellText: string): string {
  const text = trim(cellText)
  if (!text.includes("://")) return text
  return (text.split("?")[0] ?? "").replace(/\/+$/, "").split("/").at(-1) ?? ""
}

/** A link that reopens the session, over ssh when the runner is on another machine. */
function sessionLink(session: string, host: string): string {
  if (!session) return ""
  const there = encodeURIComponent(host).replaceAll("%40", "@").replaceAll("%3A", ":")
  return `ponos://session/${session}${host ? `?host=${there}` : ""}`
}

/** A code ticket's sub-type, from its column, or from the title an old one was given it in. */
function subtypeShown(page: Page): string {
  const kind = kindOf(cell(page, "type"))
  if (kind && kind !== "code") return ""
  return subtypeOf(cell(page, "subtype")) || (kind ? subtypeFromPrefix(page.title) : "")
}

interface Indexes {
  projects: ReturnType<typeof projectIndex>
  goals: ReturnType<typeof goalIndex>
}

/** The row of a ticket, as a card reads it. */
function cardOf(page: Page, { projects, goals }: Indexes, host: string) {
  const status = statusOf(page)
  const project = projects.get(related(cell(page, "project"))[0] ?? "")
  const goal = goals.get(related(cell(page, "goal"))[0] ?? "")
  const session = sessionId(word(page, "session"))
  const model = word(page, "model")
  return {
    id: bare(page.id),
    short: shortId(page.id),
    public_id: page.public_id,
    title: page.title,
    url: page.url,
    status,
    column: columnOf(status) as string,
    project: project?.name ?? "",
    project_id: project?.id ?? "",
    project_icon: project?.icon ?? { kind: "" },
    goal: goal?.name ?? "",
    goal_id: goal?.id ?? "",
    kind: project?.kind ?? "",
    type: word(page, "type"),
    subtype: subtypeShown(page),
    priority: priorityScore(cell(page, "priority") ?? DEFAULT_PRIORITY),
    model,
    model_label: modelLabel(model),
    effort: knownEffort(cell(page, "effort")),
    progress: word(page, "progress"),
    runner: word(page, "agent"),
    pull_request: word(page, "pull_request"),
    session,
    session_link: sessionLink(session, host),
    cost: cell(page, "cost"),
    duration: cell(page, "duration"),
    scheduled: minuteStamp(cell(page, "due")),
    created: page.created,
    edited: page.edited,
    excerpt: excerpt(page.result),
  }
}
type Row = ReturnType<typeof cardOf>

/** A card as the console's own move leaves it: where it is going, or why it did not go. */
function moving(card: Row, move: Move | undefined) {
  if (!move) return card
  const sync = { sync: move.state, sync_error: move.error, sync_status: move.status }
  if (move.state !== "pending") return { ...card, ...sync }
  return { ...card, ...sync, status: move.status, column: columnOf(move.status) as string }
}
type Moving = Row & Partial<{ sync: string; sync_error: string; sync_status: string }>

/** The last refusal to overwrite a ticket, until somebody edits it: to the minute, as the runner's own write is not an answer. */
function settled(card: Moving, refusal: JournalLine | undefined): Moving {
  if (!refusal || card.sync) return card
  const [edited, at] = [parseTimestamp(card.edited), parseTimestamp(refusal.at)]
  if (edited && at && Math.floor(edited.getTime() / 60_000) * 60_000 > at.getTime()) return card
  return { ...card, sync: "conflict", sync_error: refusal.detail }
}

// -- why a ready card is still there -----------------------------------------------

function clock(seconds: number): string {
  const at = new Date(seconds * 1000)
  return [at.getHours(), at.getMinutes()].map((part) => String(part).padStart(2, "0")).join(":")
}

/**
 * Why a ready card is still in its column, from the first of these that holds: its date, the
 * tickets it comes after, a pause, the credit, what the scheduler wrote of it — read only
 * while one holds its place, since one that died leaves its notes behind.
 */
function holding({ board, state, config }: PonosConsole) {
  const credits = config.runner.wait_for_credits
  const waits = [
    ["credits", credits ? waitedUntil(board, "spent") : 0],
    ["reserve", credits ? waitedUntil(board, "reserve") : 0],
    ["budget", config.budget.daily_usd > 0 ? waitedUntil(board, "budget") : 0],
  ] as const
  const waited = waits.find(([, until]) => until > 0)
  const pause = currentPause(state)
  const noted = scheduler(state) ? heldReasons(board) : null
  return ({ id, scheduled }: Row, unfinished: readonly Page[]) => {
    const moment = parseTimestamp(scheduled)
    if (moment && moment > new Date()) return { reason: "date", detail: scheduled }
    if (unfinished.length > 0) {
      const named = unfinished.map((page) => page.public_id || page.title || bare(page.id).slice(0, 8))
      return { reason: "after", detail: named.join(", ") }
    }
    if (pause) return { reason: "paused", detail: pause.until }
    if (waited) return { reason: waited[0], detail: clock(waited[1]) }
    return noted ? (noted.get(id) ?? { reason: "next", detail: "" }) : { reason: "daemon", detail: "" }
  }
}

// -- the whole of it ----------------------------------------------------------------

const same = (values: readonly string[]) => values.map((value) => ({ value, label: value }))

/** What a new ticket may be given beside its title. */
function choices(goals: Indexes["goals"]) {
  const pursued = [...goals.values()]
    .filter((goal) => goal.active)
    .map(({ id, name, projects }) => ({ value: id, label: name, projects }))
    .toSorted((one, other) => compared(one.label.toLowerCase(), other.label.toLowerCase()))
  return {
    model: same(MODEL_FAMILIES),
    effort: same(EFFORTS),
    type: KINDS.map((kind) => ({ value: kind, label: TYPES[kind] })),
    subtype: SUBTYPES.map((key) => ({ value: key, label: describeSubtype(key).option })),
    ...(pursued.length > 0 && { goal: pursued }),
  }
}

function compared(one: string, other: string): number {
  if (one === other) return 0
  return one < other ? -1 : 1
}

/** The tickets a card comes after. One named that is not there any more can never be done: it holds nothing back. */
function awaited(page: Page, known: (id: string) => Page | undefined): Page[] {
  const id = bare(page.id)
  return related(cell(page, "after")).flatMap((one) => (one === id ? [] : (known(one) ?? [])))
}

/**
 * How a ticket is read as a card: its row with the move it is making, and what it wears that
 * is not in the row — asked of the database once here, whether for a whole board or, with
 * `ticket`, for one.
 */
function reading(console: PonosConsole, ticket = "") {
  const { board, config, outbox } = console
  const { ledger } = console.tickets
  const indexes = { projects: projectIndex(ledger.query("projects")), goals: goalIndex(ledger.query("goals")) }
  const [moves, stops, checks, sentBack] = [outbox.marks(), causes(board), ciRows(board), reworkCounts(board)]
  const [phases, worked] = [currentPhases(board), spans(board, ticket)]
  let paid: ReturnType<typeof paidTickets> | undefined
  return {
    goals: indexes.goals,
    row: (page: Page) => moving(cardOf(page, indexes, config.runner.session_host), moves.get(bare(page.id))),
    wearing: (page: Page, card: Moving, after: readonly Page[]) => {
      const { id, column, pull_request } = card
      const phase = column === "running" ? phases.get(id) : undefined
      return {
        ...card,
        // The last pass's line, on a card nobody has started again, would say two states at once.
        progress: column === "ready" || column === "draft" ? "" : card.progress,
        block: column === "blocked" ? describeBlock(knownBlock(cell(page, "block")) || (stops.get(id) ?? "")) : null,
        ci: ciCard(column === "review" ? checks.get(id) : null, pull_request, {
          retries: sentBack.get(id)?.count ?? 0,
          limit: config.review.ci_retries,
        }),
        phase: phase ? { key: phase.phase, detail: phase.detail, since: phase.since } : null,
        worktime: workTime(worked.get(id) ?? [], column),
        after: after.map((other) => {
          return { id: bare(other.id), public_id: other.public_id, title: other.title, column: columnOf(statusOf(other)) }
        }),
      }
    },
    /** What a card not started yet is likely to cost and take. */
    estimate: (card: Row) => {
      const asked = { ...card, kind: kindOf(card.type) || card.kind, ticket: card.id }
      return estimateTicket(asked, (paid ??= paidTickets(endedRuns(board))))
    },
  }
}

/**
 * One ticket as its page reads it: its card, and the line that card no longer draws. A draft
 * is estimated too, its page being opened before it is put in Ready.
 */
export function ticketCard(console: PonosConsole, id: string) {
  const { ledger } = console.tickets
  const page = ledger.page(id)
  const known = (one: string) => {
    const found = getTicket(console.board, one)
    return found ? ledger.page(found.id) : undefined
  }
  const { row, wearing, estimate } = reading(console, bare(id))
  const line = row(page)
  const card = wearing(page, line, awaited(page, known))
  const waits = card.column === "ready" || card.column === "draft"
  return { ...card, ...(waits && { estimate: estimate(line) }), said: card.progress ? "" : line.progress }
}

function drawn(console: PonosConsole, pages: readonly Page[]): BoardShown & { tickets: BoardTicket[] } {
  const { board, config } = console
  const byId = new Map(pages.map((page) => [bare(page.id), page]))
  const refusals = new Map(boardConflicts(board, "tickets").map((line) => [bare(line.page), line]))
  const { goals, row, wearing, estimate } = reading(console)
  const heldBy = holding(console)

  const tickets = pages.map((page) => {
    const card = settled(row(page), refusals.get(bare(page.id)))
    const after = awaited(page, (one) => byId.get(one))
    return {
      ...wearing(page, card, after),
      ...(card.column === "ready" && {
        estimate: estimate(card),
        held: heldBy(card, after.filter((other) => !FINISHED.includes(statusOf(other)))),
      }),
    }
  })
  // Within a column, in the order the queue takes them.
  const order = new Map<string, number>(COLUMNS.map((key, index) => [key, index]))
  tickets.sort(
    (one, other) =>
      (order.get(one.column) ?? 0) - (order.get(other.column) ?? 0) ||
      other.priority - one.priority ||
      compared(one.created, other.created) ||
      compared(one.title.toLowerCase(), other.title.toLowerCase()),
  )
  return {
    tickets,
    // The statuses are fixed: every gesture has its column.
    validate: true,
    cancel: true,
    priority: true,
    plan: true,
    columns: COLUMNS.map((key) => ({ key, name: STATUS[key] })),
    choices: choices(goals),
    subtypes: SUBTYPES.map(describeSubtype),
    model: config.runner.model,
    places: config.runner.max_concurrent,
  }
}

/** The board with the latest tickets of each closed column; how many are left out, by column. */
function shortened(board: BoardShown): BoardShown {
  const hidden: Record<string, number> = {}
  const dropped = new Set<string>()
  for (const column of CLOSED) {
    const past = board.tickets
      .filter((ticket) => ticket.column === column)
      .toSorted((one, other) => sortableTimestamp(other.edited).getTime() - sortableTimestamp(one.edited).getTime())
      .slice(CLOSED_SHOWN)
    if (past.length === 0) continue
    hidden[column] = past.length
    for (const { id } of past) dropped.add(id)
  }
  if (dropped.size === 0) return board
  return { ...board, tickets: board.tickets.filter(({ id }) => !dropped.has(id)), hidden }
}

export class Board implements BoardSource {
  readonly #console: PonosConsole
  #held: { board: BoardShown; at: number; nudges: number } | undefined
  /** The status each ticket was last read in: what this console has just seen change. */
  #statuses = new Map<string, string>()
  #synced = ""

  constructor(console: PonosConsole) {
    this.#console = console
  }

  /** The board read now, and held for whoever asks next. */
  read(): BoardShown {
    const { nudges } = this.#console.watch
    const pages = this.#console.tickets.ledger.query("tickets")
    this.#synced = new Date().toISOString().replace(/\.\d+Z$/, "+00:00")
    this.#notice(pages)
    const board = drawn(this.#console, pages)
    this.#held = { board, at: performance.now(), nudges }
    return board
  }

  /** The tickets as last drawn, none before the first drawing: for what is not worth reading them all. */
  get drawn(): readonly BoardTicket[] {
    return this.#held?.board.tickets ?? []
  }

  /** The board `/api/board` answers: the one held while it is young and nothing was written since. */
  served(every: boolean): BoardShown {
    const { watch, config } = this.#console
    const held = this.#held
    const young = held && held.nudges === watch.nudges && performance.now() - held.at < config.web.poll_seconds * 1000
    const board = young ? held.board : this.read()
    return every ? board : shortened(board)
  }

  /** The line over the board: when it was last read, and the moves that have not reached it. */
  status() {
    const marks = (this.#held?.board.tickets ?? []).map((ticket) => ticket["sync"])
    const counted = (state: string) => marks.filter((mark) => mark === state).length
    return {
      synced_at: this.#synced,
      reconciled_at: this.#synced,
      drift: 0,
      pending: counted("pending"),
      failed: counted("failed"),
      conflicts: counted("conflict"),
    }
  }

  /** Write down every status seen to change: when it did, and when this side saw it. */
  #notice(pages: readonly Page[]): void {
    const seen = this.#synced.slice(11, 19)
    const changes = pages.flatMap((page) => {
      const [was, is] = [this.#statuses.get(page.id), statusOf(page)]
      if (was === undefined || was === is) return []
      const edited = page.edited.slice(11, 19) || "?"
      const detail = `${was || "—"} → ${is || "—"} · edited ${edited} on the board (to the minute) · seen ${seen} by the console`
      return [{ what: "seen", collection: "tickets", page: bare(page.id), title: page.title, detail } as const]
    })
    this.#statuses = new Map(pages.map((page) => [page.id, statusOf(page)]))
    quietly(undefined, () => writeBoardJournal(this.#console.board, changes))
  }
}

/** What a ticket being written is likely to cost and take, asked as the form's fields change. */
export function estimated(console: PonosConsole, given: { project: string; type: string; subtype: string; model: string }) {
  const project = projectIndex(console.tickets.ledger.query("projects")).get(bare(given.project))
  const subtype = given.type === "code" || given.type === "" ? given.subtype : ""
  const asked = { project: project?.name ?? "", kind: given.type || (project?.kind ?? ""), subtype, model: given.model }
  return { estimate: estimateTicket(asked, paidTickets(endedRuns(console.board))) }
}
