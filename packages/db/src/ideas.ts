/**
 * The ideas proposed, what was decided about each, and the passes that find them — the tables
 * of `ideas.py` and `idea_schedule.py`.
 *
 * **An idea is ours, a ticket is the board's.** Nine out of ten are thrown away, and a board is
 * no place for a discarded thought. None is deleted for it: it is still there to be taken back,
 * and to keep the next batch from proposing it again.
 *
 * **A batch is written even when it found nothing**, since its session was paid all the same.
 *
 * **The next moment is written before the pass is done**, with the keys it was drawn from: edit
 * the frequency, and the old moment is nobody's.
 */

import {
  bare,
  categoryOf,
  type Idea,
  type IdeaDetail,
  ideaKind,
  ideaScope,
  type IdeaStatus,
  ideaTitle,
  ideaWritten,
  Invalid,
  localStamp,
  type ProposedIdea,
  said,
  scoreOf,
  scoreReason,
} from "@ponos/core"
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { NotFound, quietly } from "./errors.ts"
import { record, spelled } from "./json.ts"
import { ideaBatches, ideaPasses, ideaPlan, ideas } from "./schema.ts"

type Row = typeof ideas.$inferSelect

const ideaOf = ({ detail, kind, ...row }: Row): Idea => {
  return { ...row, kind: kind === "project" ? "project" : "ticket", detail: record(detail) ?? {} }
}

/** Those of one scope, or of every one for null. */
const within = (project: string | null) => (project === null ? undefined : eq(ideas.project, bare(project)))

export function getIdea(board: Database, id: number): Idea {
  const row = board.read((orm) => orm.select().from(ideas).where(eq(ideas.id, id)).get())
  if (!row) throw new NotFound(`no idea ${id}`)
  return ideaOf(row)
}

/** The ideas of one scope in those statuses, in the order they came. */
export function listIdeas(board: Database, project: string, statuses: readonly IdeaStatus[] = ["proposed"]): Idea[] {
  const which = and(within(project), inArray(ideas.status, [...statuses]))
  return board.read((orm) => orm.select().from(ideas).where(which).orderBy(asc(ideas.id)).all()).map(ideaOf)
}

/** Every idea of one scope, or of all of them for null, whatever became of it, the newest first. */
export function everyIdea(board: Database, project: string | null = null): Idea[] {
  return board.read((orm) => orm.select().from(ideas).where(within(project)).orderBy(desc(ideas.id)).all()).map(ideaOf)
}

/** Every title ever proposed for that scope. */
export function knownIdeas(board: Database, project: string): string[] {
  return everyIdea(board, project).toReversed().map(({ title }) => title)
}

/** The ideas with no score, of one scope or of all: one thrown away or made a ticket is not worth paying one for. */
export function unscoredIdeas(board: Database, project: string | null = null): Idea[] {
  const which = and(within(project), isNull(ideas.score), inArray(ideas.status, ["proposed", "kept"]))
  return board.read((orm) => orm.select().from(ideas).where(which).orderBy(asc(ideas.id)).all()).map(ideaOf)
}

/** The idea decided last, in one scope or in any. */
export function lastDecided(board: Database, project: string | null = null): Idea | null {
  const which = and(within(project), ne(ideas.status, "proposed"), isNotNull(ideas.decided_at))
  const row = board.read((orm) => orm.select().from(ideas).where(which).orderBy(desc(ideas.decided_at), desc(ideas.id)).get())
  return row ? ideaOf(row) : null
}

/** How many batches were asked for, and what they cost together. */
export function ideasSpent(board: Database, project: string | null = null): { batches: number; cost: number } {
  const which = project === null ? undefined : eq(ideaBatches.project, bare(project))
  const rows = board.read((orm) => orm.select({ cost: ideaBatches.cost_usd }).from(ideaBatches).where(which).all())
  return { batches: rows.length, cost: rows.reduce((sum, { cost }) => sum + (cost ?? 0), 0) }
}

// -- writing ---------------------------------------------------------------------

export interface Batch {
  /** "" for the workspace. */
  project: string
  model: string
  cost: number | null
  ideas: readonly ProposedIdea[]
  error?: string
}

/** Write a batch and its ideas, each with its share of the cost; the ideas as they are kept. */
export function recordIdeas(board: Database, { model, cost, ideas: found, error = "", ...given }: Batch): { batch: number; ideas: Idea[] } {
  const [project, now] = [bare(given.project), stamp()]
  const scope = ideaScope(project)
  const share = cost !== null && found.length > 0 ? cost / found.length : null
  return board.write((orm) => {
    const row = { scope, project, model, created_at: now, count: found.length, cost_usd: cost, error }
    const batch = orm.insert(ideaBatches).values(row).returning().get().id
    const kept = found.map(({ detail, ...idea }) => {
      const its = { batch, scope, project, cost_usd: share, created_at: now, changed_at: now }
      return orm.insert(ideas).values({ ...idea, ...its, detail: spelled(detail) }).returning().get()
    })
    return { batch, ideas: kept.map(ideaOf) }
  })
}

/** Who writes, by the name and the picture they have now. */
export interface IdeaAuthor {
  name: string
  avatar: string
}
const NOBODY: IdeaAuthor = { name: "", avatar: "" }

export interface WrittenIdea {
  project: string
  title: string
  description?: string
  kind?: string
  category?: string
}

/** Keep an idea somebody wrote by hand: no batch, nothing paid for it. */
export function writeIdea(board: Database, written: WrittenIdea, { name, avatar } = NOBODY): Idea {
  const [project, now] = [bare(written.project), stamp()]
  const row = {
    scope: ideaScope(project),
    project,
    kind: ideaKind(written.kind, project),
    category: categoryOf(written.category),
    title: titled(written.title),
    description: ideaWritten(written.description ?? ""),
    origin: "manual",
    author: name,
    author_avatar: avatar,
    created_at: now,
    changed_at: now,
  }
  return ideaOf(board.write((orm) => orm.insert(ideas).values(row).returning().get()))
}

function titled(text: string): string {
  const title = ideaTitle(text)
  if (!title) throw new Invalid("an idea needs a title")
  return title
}

/** Reword an idea, and say who did: its author stays its author. No category leaves the one it has. */
export function editIdea(
  board: Database,
  id: number,
  { title, description, category }: { title: string; description: string; category?: string },
  { name, avatar } = NOBODY,
): Idea {
  return change(board, id, {
    title: titled(title),
    description: ideaWritten(description),
    ...(category !== undefined && { category: categoryOf(category) }),
    edited_by: name,
    edited_by_avatar: avatar,
    edited_at: stamp(),
  })
}

function change(board: Database, id: number, values: Partial<Row>): Idea {
  const row = board.write((orm) => orm.update(ideas).set(values).where(eq(ideas.id, id)).returning().get())
  if (!row) throw new NotFound(`no idea ${id}`)
  return ideaOf(row)
}

/** What was decided about an idea, and the pages of the board it became. */
export function decideIdea(board: Database, id: number, status: IdeaStatus, { ticket = "", created = "" } = {}): Idea {
  const now = stamp()
  return change(board, id, {
    status,
    decided_at: status === "proposed" ? null : now,
    changed_at: now,
    ...(ticket && { ticket }),
    ...(created && { created }),
  })
}

/** A session is scoring it: until then it says so, rather than “not scored”. */
export function scoringIdea(board: Database, id: number): void {
  detailed(board, id, { scoring: stamp() })
}

/** An idea's score and why; or, for null, that the session gave none, and why not. */
export function scoredIdea(board: Database, id: number, score: number | null, { reason = "", error = "" } = {}): Idea {
  if (score === null) return detailed(board, id, { scoring: undefined, score_error: scoreReason(error) || undefined })
  const given = { scoring: undefined, score_error: undefined, score_reason: scoreReason(reason) }
  return detailed(board, id, given, { score: scoreOf(score) })
}

/** Change a few keys of an idea's detail; one that is undefined is dropped. */
function detailed(board: Database, id: number, changes: IdeaDetail, values: Partial<Row> = {}): Idea {
  return board.write((orm) => {
    const which = eq(ideas.id, id)
    const row = orm.select().from(ideas).where(which).get()
    if (!row) throw new NotFound(`no idea ${id}`)
    const kept = Object.entries({ ...record(row.detail), ...changes }).filter(([, value]) => value !== undefined)
    const detail = spelled(Object.fromEntries(kept))
    return ideaOf(orm.update(ideas).set({ ...values, detail }).where(which).returning().get() ?? row)
  })
}

/** Drop the ideas and the batches of a project that was deleted; how many ideas went. */
export function forgetIdeas(board: Database, project: string): number {
  return board.write((orm) => {
    orm.delete(ideaBatches).where(eq(ideaBatches.project, bare(project))).run()
    return Number(orm.delete(ideas).where(eq(ideas.project, bare(project))).run().changes)
  })
}

// -- the passes --------------------------------------------------------------------

/** The moment kept for the next pass, and the keys it was drawn from; null for none that reads. */
export function plannedPass(board: Database): { signature: string; at: Date } | null {
  const row = quietly(undefined, () => board.read((orm) => orm.select().from(ideaPlan).get()))
  const at = new Date(row?.next_at ?? Number.NaN)
  return row && !Number.isNaN(at.getTime()) ? { signature: row.signature, at } : null
}

/** Write the next moment down, or forget it when there is none. */
export function planPass(board: Database, signature: string, at: Date | null): void {
  board.write((orm) => {
    orm.delete(ideaPlan).run()
    if (at) orm.insert(ideaPlan).values({ signature, next_at: localStamp(at, "minutes") }).run()
  })
}

/** One pass, as the Ideas page reports it. */
export interface IdeaPass {
  at: string
  found: number
  cost_usd: number
  /** How many scopes were searched. */
  projects: number
  /** Those stepped over, by name, and why. */
  skipped: Record<string, string>
  error: string
}

export function recordPass(board: Database, { skipped, ...pass }: IdeaPass): void {
  board.write((orm) => orm.insert(ideaPasses).values({ ...pass, skipped: spelled(skipped) }).run())
}

export function lastPass(board: Database): IdeaPass | null {
  const row = quietly(undefined, () => board.read((orm) => orm.select().from(ideaPasses).orderBy(desc(ideaPasses.id)).get()))
  if (!row) return null
  const { id: _, skipped, ...pass } = row
  const named = Object.entries(record(skipped) ?? {}).map(([name, why]) => [name, said(why)])
  return { ...pass, skipped: Object.fromEntries(named) }
}
