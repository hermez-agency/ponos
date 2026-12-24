/**
 * Every run, and every step of it, kept where the console can ask for them — `journal.py`.
 *
 * A run is a row, a step a row under it, written as the session goes. A step is the line
 * you scan, not the payload: what a command printed stays in the `.jsonl`.
 *
 * **It never fails a ticket.** Every write is caught, and a database that refuses one
 * switches the journal off for the rest of the run.
 *
 * **A step knows the message it ended on** — `anchor`, what `--resume-session-at` cuts at.
 * A tool call ends on its result, not on the call: cut there, a new session keeps what the
 * call answered. A subagent's step has none: its messages are not the session's own.
 */

import { basename } from "node:path"

import { bare, trim } from "@ponos/core"
import { and, asc, count, desc, eq, gt, isNotNull, isNull, lt, max, min, ne, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
import { isDatabaseFailure, quietly } from "./errors.ts"
import { runs, steps } from "./schema.ts"

/** How many steps one page of the console holds. */
export const PAGE = 200

/** What a step's text is cut to: a floor under the caps of whoever describes it. */
const TEXT = 8000

/** One line of the story: what was done, and to what. */
export interface Step {
  label: string
  detail: string
  /** Prose: what the agent said, as opposed to what it did. */
  said: boolean
}

/** What makes steps of an event of the session — `progress.describe`. */
export type Describe = (payload: Record<string, unknown>) => Step[]
export type Say = (message: string) => void

type RunRow = typeof runs.$inferSelect

export type NewRun = { ticket: string } & Partial<
  Pick<
    RunRow,
    | "title"
    | "kind"
    | "subtype"
    | "project"
    | "agent"
    | "session"
    | "log"
    | "model"
    | "effort"
    | "chosen"
    | "escalated"
    | "parent"
    | "parent_position"
  >
>

function cut(text: string): string {
  // By characters, as the Python counts: an emoji is never cut in two.
  return text.length <= TEXT ? text : Array.from(text).slice(0, TEXT).join("")
}

function cells({ label, detail, said }: Step) {
  if (said) return { kind: "said", tool: "", text: cut(label) }
  if (label === "Error") return { kind: "error", tool: "", text: cut(detail) }
  return { kind: "tool", tool: label, text: cut(detail) }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** What a run needs of whoever runs it. */
export interface RunOptions {
  describe: Describe
  say?: Say
}

/**
 * One run being written down: opened before its session, fed its events, closed after its
 * report. Every method can be called on a journal that is off, and does nothing then.
 */
export class Run {
  /** Null once the journal is off. */
  id: number | null
  position = 0
  /** What the run has cost so far: two sessions add up when a lost one was started again. */
  cost: number | null = null
  readonly #board: Database
  readonly #describe: Describe
  readonly #say: Say
  /** The message that made each call, until its result comes back. */
  readonly #calls = new Map<string, string>()

  private constructor(board: Database, id: number | null, { describe, say = () => {} }: RunOptions) {
    this.#board = board
    this.id = id
    this.#describe = describe
    this.#say = say
  }

  static start(board: Database, given: NewRun, options: RunOptions): Run {
    try {
      const row = { ...given, ticket: bare(given.ticket), started_at: stamp() }
      const { id } = board.write((orm) => orm.insert(runs).values(row).returning({ id: runs.id }).get())
      return new Run(board, id, options)
    } catch (error) {
      if (!isDatabaseFailure(error)) throw error
      options.say?.(`    ! run journal off for this ticket: ${error instanceof Error ? error.message : error}`)
      return new Run(board, null, options)
    }
  }

  /**
   * A run a runner before this one opened, carried on where it was left. One already closed
   * is not reopened: the caller opens a new one.
   */
  static resume(board: Database, id: number, options: RunOptions): Run {
    const found = quietly(undefined, () =>
      board.read((orm) => {
        const row = orm.select().from(runs).where(eq(runs.id, id)).get()
        const last = orm.select({ last: max(steps.position) }).from(steps).where(eq(steps.run, id)).get()
        return row && { row, last: last?.last ?? 0 }
      }),
    )
    if (!found || found.row.ended_at !== null) return new Run(board, null, options)
    const run = new Run(board, id, options)
    run.cost = found.row.cost_usd
    run.position = found.last
    return run
  }

  get open(): boolean {
    return this.id !== null
  }

  /** One stream-json event: its steps, and its price when it is the last one. */
  event(payload: Record<string, unknown>): void {
    if (payload["type"] === "system" && payload["subtype"] === "init") {
      // What was asked (`--model`, or nothing) is not always what answers.
      const announced = payload["model"]
      if (typeof announced === "string" && trim(announced)) this.#change({ reported: trim(announced) })
      return
    }
    if (payload["type"] === "result") {
      const spent = payload["total_cost_usd"]
      if (typeof spent !== "number" || !this.open) return
      this.cost = (this.cost ?? 0) + spent
      this.#change({ cost_usd: this.cost })
      return
    }
    if (!this.open) return
    const anchor = this.#anchor(payload)
    this.#add(this.#describe(payload), anchor)
  }

  /** One line of the story the session did not write itself: a guard that blocked it. */
  note(step: Step): void {
    this.#add([step], "")
  }

  #add(described: readonly Step[], anchor: string): void {
    if (described.length === 0) return
    const at = stamp()
    this.#write((orm, run) => {
      const rows = described.map((step) => {
        this.position += 1
        return { run, position: this.position, at, ...cells(step), cost_usd: this.cost, anchor }
      })
      orm.insert(steps).values(rows).run()
    })
  }

  /**
   * The message of the session this event is, and the calls it answers anchored on it. ""
   * for a subagent's event, or one without a uuid: its steps cannot be branched from.
   */
  #anchor(payload: Record<string, unknown>): string {
    const uuid = payload["uuid"]
    if (payload["parent_tool_use_id"] || typeof uuid !== "string") return ""
    const message = payload["message"]
    const blocks = isRecord(message) ? message["content"] : null
    if (!Array.isArray(blocks)) return uuid
    for (const block of blocks) {
      if (!isRecord(block)) continue
      if (block["type"] === "tool_use" && typeof block["id"] === "string") {
        this.#calls.set(block["id"], uuid)
      } else if (block["type"] === "tool_result") {
        const call = String(block["tool_use_id"] ?? "")
        const called = this.#calls.get(call)
        this.#calls.delete(call)
        if (called) {
          this.#write((orm, run) => {
            const which = and(eq(steps.run, run), eq(steps.anchor, called))
            orm.update(steps).set({ anchor: uuid }).where(which).run()
          })
        }
      }
    }
    return uuid
  }

  /** The session was started over: same run, a new session and its own log. */
  again(session: string, log: string): void {
    this.#change({ session, log })
  }

  /** What the ticket came to. Once: a run closed is not reopened. */
  end(
    status: string,
    { reason = "", code = "", report = "" }: { reason?: string; code?: string; report?: string } = {},
  ): void {
    this.#change({ ended_at: stamp(), status, reason: cut(reason), code, cost_usd: this.cost, report }, true)
  }

  #change(values: Partial<RunRow>, onlyOpen = false): void {
    this.#write((orm, id) => {
      const which = and(eq(runs.id, id), onlyOpen ? isNull(runs.ended_at) : undefined)
      orm.update(runs).set(values).where(which).run()
    })
  }

  #write(work: (orm: Orm, run: number) => void): void {
    const run = this.id
    if (run === null) return
    try {
      this.#board.write((orm) => work(orm, run))
    } catch (error) {
      if (!isDatabaseFailure(error)) throw error
      this.#say(`    ! run journal off for this ticket: ${error instanceof Error ? error.message : error}`)
      this.id = null
    }
  }
}

/** The moment of a run's last step. */
const lastStep = sql<string | null>`(SELECT max(${steps.at}) FROM ${steps} WHERE ${steps.run} = ${runs.id})`

/**
 * Close the runs a dead runner left open, on the moment of their last step; how many. Left
 * open, a run was “in progress” for good, and every count read it as one. Those of the
 * tickets in `live` are kept.
 */
export function interrupted(board: Database, live: ReadonlySet<string>): number {
  return quietly(0, () =>
    board.write((orm) => {
      const left = orm.select({ id: runs.id, ticket: runs.ticket }).from(runs).where(isNull(runs.ended_at)).all()
      const dead = left.filter((run) => !live.has(run.ticket))
      for (const { id } of dead) {
        const ended = sql`coalesce(${lastStep}, ${runs.started_at})`
        orm
          .update(runs)
          .set({ status: "failed", code: "worktree.interrupted", ended_at: ended })
          .where(eq(runs.id, id))
          .run()
      }
      return dead.length
    }),
  )
}

// -- reading -----------------------------------------------------------------

/**
 * A ticket's full id, however it was given. Full, so that a run is looked up on its index;
 * only the short form, typed by hand, is looked for among the runs: the latest it ends.
 */
function ticketKey(orm: Orm, reference: string): string {
  const said = trim(reference).replace(/\/+$/, "").split("/").at(-1) ?? ""
  // A dashed UUID first: cut at its last dash, it would be a short id of twelve characters.
  const whole = bare(said).toLowerCase()
  if (/^[0-9a-f]{32}$/.test(whole)) return whole
  const key = (said.split("-").at(-1) ?? "").toLowerCase()
  if (key.length === 32) return key
  const found = orm
    .select({ ticket: runs.ticket })
    .from(runs)
    .where(sql`substr(${runs.ticket}, -8) = ${key.slice(-8)}`)
    .orderBy(desc(runs.started_at), desc(runs.id))
    .get()
  return found?.ticket ?? key
}

/** What the guards of a project blocked, newest first. */
export function guardBlocks(board: Database, project: string, limit = 20) {
  return quietly([], () =>
    board.read((orm) =>
      orm
        .select({ ticket: runs.ticket, title: runs.title, at: steps.at, text: steps.text })
        .from(steps)
        .innerJoin(runs, eq(runs.id, steps.run))
        .where(and(eq(steps.tool, "Guard"), eq(runs.project, project)))
        .orderBy(desc(steps.id))
        .limit(limit)
        .all(),
    ),
  )
}

const RUN = {
  id: runs.id,
  ticket: runs.ticket,
  title: runs.title,
  kind: runs.kind,
  project: runs.project,
  agent: runs.agent,
  session: runs.session,
  log: runs.log,
  started_at: runs.started_at,
  ended_at: runs.ended_at,
  status: runs.status,
  reason: runs.reason,
  code: runs.code,
  cost_usd: runs.cost_usd,
  model: runs.model,
  effort: runs.effort,
  reported: runs.reported,
  parent: runs.parent,
  parent_position: runs.parent_position,
  steps: sql`(SELECT count(*) FROM ${steps} WHERE ${steps.run} = ${runs.id})`.mapWith(Number),
}

/** The runs of one ticket — or of every ticket — newest first. */
export function listRuns(board: Database, ticket = "", limit = 50) {
  return board.read((orm) =>
    orm
      .select(RUN)
      .from(runs)
      .where(ticket ? eq(runs.ticket, ticketKey(orm, ticket)) : undefined)
      .orderBy(desc(runs.started_at), desc(runs.id))
      .limit(limit)
      .all()
      .map((run) => ({ ...run, log: basename(run.log) })),
  )
}

export function getRun(board: Database, id: number) {
  const run = board.read((orm) => orm.select(RUN).from(runs).where(eq(runs.id, id)).get())
  return run ? { ...run, log: basename(run.log) } : null
}

/** A ticket's ended runs, oldest first, with what each wrote on its page. */
export function endedRunsOf(board: Database, ticket: string) {
  const { id, ticket: whose, started_at, ended_at, status, reason, cost_usd, report } = runs
  return quietly([], () =>
    board.read((orm) =>
      orm
        .select({ id, ticket: whose, started_at, ended_at, status, reason, cost_usd, report })
        .from(runs)
        .where(and(eq(whose, ticketKey(orm, ticket)), isNotNull(ended_at)))
        .orderBy(asc(started_at), asc(id))
        .all(),
    ),
  )
}

/** A run as an interval; `last` is the moment of its last step, all that is known of one still open. */
export interface Span {
  start: string
  end: string | null
  status: string | null
  code: string
  last: string
}

/** The runs of one ticket, or of every ticket, as intervals. */
export function spans(board: Database, ticket = ""): Map<string, Span[]> {
  const rows = quietly([], () =>
    board.read((orm) =>
      orm
        .select({
          ticket: runs.ticket,
          start: runs.started_at,
          end: runs.ended_at,
          status: runs.status,
          code: runs.code,
          last: sql<string | null>`CASE WHEN ${runs.ended_at} IS NULL THEN ${lastStep} END`,
        })
        .from(runs)
        .where(ticket ? eq(runs.ticket, ticketKey(orm, ticket)) : undefined)
        .orderBy(asc(runs.id))
        .all(),
    ),
  )
  const found = new Map<string, Span[]>()
  for (const { ticket: key, last, ...span } of rows) {
    found.set(key, [...(found.get(key) ?? []), { ...span, last: last ?? span.start }])
  }
  return found
}

/** The last run of a ticket whose model the runner chose, and how it ended. */
export function chosenRun(board: Database, ticket: string) {
  const row = quietly(undefined, () =>
    board.read((orm) =>
      orm
        .select({ model: runs.model, status: runs.status, escalated: runs.escalated })
        .from(runs)
        .where(and(eq(runs.ticket, bare(ticket)), eq(runs.chosen, true)))
        .orderBy(desc(runs.started_at), desc(runs.id))
        .get(),
    ),
  )
  return row ? { ...row, status: row.status ?? "" } : null
}

/**
 * One page of a run's steps, in reading order: the last `limit` by default, those just
 * before `before`, scrolling back, or every one after `after`. `more` says whether there
 * are older ones than the first returned.
 */
export function runSteps(
  board: Database,
  run: number,
  { before = 0, after = 0, limit = PAGE }: { before?: number; after?: number; limit?: number } = {},
) {
  return board.read((orm) => {
    const asked = orm.select().from(steps)
    const many = Math.max(1, Math.min(Math.trunc(limit), 1000))
    const rows = after
      ? asked.where(and(eq(steps.run, run), gt(steps.position, after))).orderBy(asc(steps.position)).limit(many).all()
      : asked
          .where(and(eq(steps.run, run), before ? lt(steps.position, before) : undefined))
          .orderBy(desc(steps.position))
          .limit(many)
          .all()
          .toReversed()
    const whole = orm
      .select({ count: count(), first: min(steps.position) })
      .from(steps)
      .where(eq(steps.run, run))
      .get()
    const [oldest] = rows
    return {
      run,
      count: whole?.count ?? 0,
      steps: rows.map(({ position, at, kind, tool, text, cost_usd, anchor }) => ({
        position,
        at,
        kind,
        label: kind === "said" ? text : kind === "error" ? "Error" : tool,
        detail: kind === "said" ? "" : text,
        said: kind === "said",
        ...(cost_usd === null ? {} : { cost_usd }),
        // Whether a new session can start from here.
        forkable: anchor !== "",
      })),
      more: oldest !== undefined && oldest.position > (whole?.first ?? 0),
    }
  })
}

/** The message of its session a run's step ended on, "" when it has none. */
export function stepAnchor(board: Database, run: number, position: number): string {
  const which = and(eq(steps.run, run), eq(steps.position, position))
  return board.read((orm) => orm.select().from(steps).where(which).get())?.anchor ?? ""
}

/** What the CLI reported it ran on, or what was asked. */
const ran = sql<string>`COALESCE(NULLIF(${runs.reported}, ''), ${runs.model}, '')`

/** The model each session ran on. */
export function sessionModels(board: Database): Map<string, string> {
  const rows = quietly([], () =>
    board.read((orm) =>
      orm.select({ session: runs.session, model: ran }).from(runs).where(ne(runs.session, "")).orderBy(runs.id).all(),
    ),
  )
  return new Map(rows.filter((row) => row.model).map((row) => [row.session, row.model]))
}

/** Every run that ended, oldest first, cut down to what runs are compared on. */
export function endedRuns(board: Database) {
  const { ticket, project, kind, subtype, started_at, ended_at, cost_usd, status, code } = runs
  return quietly([], () =>
    board.read((orm) =>
      orm
        .select({ ticket, project, kind, subtype, model: ran, started_at, ended_at, cost_usd, status, code })
        .from(runs)
        .where(isNotNull(ended_at))
        .orderBy(asc(runs.id))
        .all(),
    ),
  )
}
