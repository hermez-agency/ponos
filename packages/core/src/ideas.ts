/**
 * Ideas Ponos proposes, and what was decided about each — the half of `ideas.py` that touches
 * nothing: what a session is asked, what its answer means, and which ideas are the same one.
 * What is kept is in `@ponos/db`.
 *
 * **Never twice.** Everything already proposed for the scope goes into the prompt, and what the
 * model says again anyway is dropped here: a comparison of two titles does not forget.
 *
 * **One category, or none.** An idea that is two things at once is one that was not decided, so
 * an answer that names none of the four is left unsorted rather than guessed.
 *
 * **A missing score is not a zero.** A zero is a judgement. The grid is written in the prompt,
 * the same for an idea proposed and for one written by hand, so that scores compare.
 */

import { casefold, flat, head, lines, round, said, trim, unaccented, WORD } from "./text.ts"
import { similarity } from "./similarity.ts"
import type { Voice } from "./voice.ts"

export const IDEA_KINDS = ["ticket", "project"] as const
export type IdeaKind = (typeof IDEA_KINDS)[number]
export const IDEA_STATUSES = ["proposed", "kept", "discarded", "ticket"] as const
export type IdeaStatus = (typeof IDEA_STATUSES)[number]
/** One of the four, or "" for an idea nobody sorted. */
export const IDEA_CATEGORIES = ["ux", "feature", "security", "technical"] as const

/** Where a score turns green, and orange; under that it is red. */
export const GREEN = 70
export const ORANGE = 40

/** Ideas already there are scored this many to a call, none of which may cost more than this. */
export const SCORE_BATCH = 20
export const SCORE_CEILING_USD = 0.5
/** What a call is estimated to cost: the CLI's own preamble, then a price per token well above the light model's. */
const SCORE_OVERHEAD_USD = 0.2
const SCORE_USD_PER_TOKEN = 0.00001
/** Past this, the session that was scoring an idea is gone. */
const SCORING_FOR_MINUTES = 10

/** Ten short objects: a session still writing after three minutes is doing the work instead. */
export const IDEAS_TIMEOUT_MINUTES = 3
export const SCORE_TIMEOUT_MINUTES = 3
export const IDEA_TITLE_LIMIT = 90
const DESCRIPTION_LINES = 3
const DESCRIPTION_LIMIT = 320
/** One written by hand is not a card the model filled: room for a paragraph. */
const WRITTEN_LIMIT = 4000

/**
 * How alike two titles may be before they are one idea: letter by letter, high, since ideas
 * share their openings (“Export to CSV”, “Export to PDF”), then by their words in any order.
 */
const SIMILAR = 0.9
const SAME_WORDS = 0.8

/** What a prompt carries at most of each source. */
interface Limits {
  readonly brief: number
  readonly context: number
  readonly goals: number
  readonly tickets: number
  readonly known: number
}
const README_LIMIT = 4000
const PROPOSING: Limits = { brief: 4000, context: 2000, goals: 2000, tickets: 40, known: 200 }
const SCORING: Limits = { brief: 1500, context: 800, goals: 800, tickets: 25, known: 60 }

/** The most tickets a prompt lists. */
export const IDEA_TICKETS = PROPOSING.tickets

const RUBRIC = `Score each idea from 0 to 100 by this grid, and add up the four:
- impact for whoever uses the project, or for the business it serves: up to 40;
- fit with the brief and the context of the project: up to 25;
- gain against the effort it takes: up to 20;
- originality — no repeat of a ticket or an idea listed below: up to 15.`

const PROMPT = `You are proposing ideas to somebody who will read them one at a time and keep or throw away each one. Do not carry any of them out, do not open anything: read what is below and propose.

{scope}

Propose exactly {count} ideas, each of them new: none of them may repeat, reword or narrow an idea listed under "Already proposed", nor a ticket listed under "Tickets". Prefer ideas that are concrete, useful and small enough to be one piece of work.

Answer with a JSON array and nothing else — no preamble, no fence. One object per idea:

- "title": what to do, in one line of {title_limit} characters at most;
- "description": why it is worth doing, in {lines} short lines at most;
- "kind": {kinds};
- "category": one of "ux" (the interface and how it feels to use), "feature" (something new that is worth something to whoever uses it), "security" (a flaw or a risk), "technical" (refactoring, performance, technical debt) — exactly one of them;
- "where": where the work happens — the part of the project, the files, the service — in one sentence;
- "done": a list of two to four checks that say the work is finished;
- "out": a list of one to three things this idea does not include;
- "score": a whole number from 0 to 100, by the grid below;
- "score_reason": one line that says why it has that score.

{rubric}

{language}
{sections}`

const SCORE_PROMPT = `You are scoring ideas somebody will read one at a time, to decide which are worth turning into a piece of work. Do not carry any of them out, do not open anything: read what is below and score.

{scope}

{rubric}

Answer with a JSON array and nothing else — no preamble, no fence. One object per idea, in any order:

- "id": the idea's number, as written under "Ideas to score";
- "score": a whole number from 0 to 100;
- "score_reason": one line that says why it has that score.

Write every reason in {language}.

# Ideas to score

{ideas}
{sections}`

const GLOBAL = `The scope is the whole workspace: ideas of new projects worth starting, or of improvements that cut across the existing projects.`
const PROJECT = `The scope is one project, {name}: ideas for this project only.`
const KINDS_GLOBAL = '"project" for a new project worth starting, "ticket" for an improvement to the existing work'
const KINDS_PROJECT = '"ticket", always'

/** What an idea says past its title: where, the checks, what is left out, why its score. */
export type IdeaDetail = Record<string, unknown>

/** An idea a session proposed, before it is kept. */
export interface ProposedIdea {
  title: string
  description: string
  kind: IdeaKind
  category: string
  score: number | null
  detail: IdeaDetail
}

/** An idea, as the board keeps it. */
export interface Idea extends ProposedIdea {
  id: number
  batch: number | null
  scope: string
  /** The project it was proposed for; "" for the workspace. */
  project: string
  status: string
  /** The draft it became, and the project it created: both stay once the decision is taken back. */
  ticket: string
  created: string
  cost_usd: number | null
  created_at: string
  decided_at: string | null
  /** `ponos`, or `manual` with the name of who wrote it. */
  origin: string
  author: string
  author_avatar: string
  edited_by: string
  edited_by_avatar: string
  edited_at: string | null
  changed_at: string | null
}

/** A goal being worked toward, as a prompt lists it. */
export interface Objective {
  name: string
  criterion: string
  due: string
}

export const ideaScope = (project: string): "project" | "global" => (project ? "project" : "global")

/** Whether a session is scoring it now: one that started recently enough to still be. */
export function isBeingScored({ detail, score }: Idea): boolean {
  const since = Date.now() - Date.parse(said(detail["scoring"]))
  return score === null && since < SCORING_FOR_MINUTES * 60_000
}

const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : [])

/** The idea as the console reads it. */
export function shownIdea(idea: Idea) {
  const { detail, score } = idea
  const { id, batch, scope, project, kind, category, title, description, status, ticket, created } = idea
  return {
    id,
    batch,
    scope,
    project,
    kind,
    category,
    score,
    score_reason: said(detail["score_reason"]),
    score_error: score === null ? said(detail["score_error"]) : "",
    tone: toneOf(score),
    scoring: isBeingScored(idea),
    title,
    description,
    where: said(detail["where"]),
    done: listOf(detail["done"]),
    out: listOf(detail["out"]),
    status,
    ticket,
    created,
    cost_usd: idea.cost_usd,
    created_at: idea.created_at,
    decided_at: idea.decided_at,
    changed_at: idea.changed_at || idea.created_at,
    origin: idea.origin,
    author:
      idea.origin === "ponos"
        ? { kind: "ponos", name: "Ponos", avatar: "" }
        : { kind: "human", name: idea.author, avatar: idea.author_avatar },
    edited: idea.edited_at ? { name: idea.edited_by, avatar: idea.edited_by_avatar, at: idea.edited_at } : null,
  }
}

// -- what a session is asked ---------------------------------------------------

/** What a prompt gives to read. A source with nothing in it is left out: an empty heading reads as a claim. */
export interface IdeaSources {
  /** The project's name; "" for the whole workspace. */
  project?: string
  brief?: string
  readme?: string
  /** Title and column, the latest first. */
  tickets?: readonly (readonly [title: string, column: string])[]
  /** The name of every project, for the workspace. */
  projects?: readonly string[]
  context?: string
  objectives?: readonly Objective[]
  /** Every title already proposed for the scope. */
  known?: readonly string[]
  language?: string
}

function section(heading: string, body: string): string[] {
  return body ? [`\n# ${heading}\n\n${body}\n`] : []
}

/** Material to read, not a criterion: the grid is the same with or without the goals. */
function objectivesSaid(objectives: readonly Objective[], limit: number): string {
  const told = objectives.map(({ name, criterion, due }) => {
    const details = [...(criterion ? [`criterion: ${criterion}`] : []), ...(due ? [`due: ${due}`] : [])]
    return `- ${name}${details.length > 0 ? ` (${details.join("; ")})` : ""}`
  })
  return head(told.join("\n"), limit)
}

const bullets = (listed: readonly string[]): string => listed.map((one) => `- ${one}`).join("\n")

function sections(given: IdeaSources, limits: Limits, others: string): string {
  const { context = "", objectives = [], projects = [], brief = "", readme = "", tickets = [], known = [] } = given
  const listed = tickets.slice(0, limits.tickets).map(([title, column]) => (column ? `${title} (${column})` : title))
  return [
    ...section("Who the ideas are for", head(trim(context), limits.context)),
    ...section("Les caps du moment", objectivesSaid(objectives, limits.goals)),
    ...section("Projects", bullets(projects)),
    ...section("The project's brief", head(trim(brief), limits.brief)),
    ...section("The project's README", head(trim(readme), README_LIMIT)),
    ...section("Tickets", bullets(listed)),
    ...section(others, bullets(known.slice(0, limits.known))),
  ].join("")
}

/** The blanks of a prompt, filled at once: what fills one is never read for another. */
function filled(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (blank, name: string) => values[name] ?? blank)
}

const scopeSaid = (project: string): string => (project ? filled(PROJECT, { name: project }) : GLOBAL)

export function ideaPrompt(given: IdeaSources & { count: number }): string {
  const { project = "", language = "English", count } = given
  return filled(PROMPT, {
    scope: scopeSaid(project),
    count: String(count),
    title_limit: String(IDEA_TITLE_LIMIT),
    lines: String(DESCRIPTION_LINES),
    kinds: project ? KINDS_PROJECT : KINDS_GLOBAL,
    rubric: RUBRIC,
    language: `Write every title and description in ${language}.`,
    sections: sections(given, PROPOSING, "Already proposed"),
  })
}

/**
 * What the light model is asked to score ideas already stored: by the grid a batch is scored
 * by, beside every other idea of the scope — none is compared with itself.
 */
export function scorePrompt(candidates: readonly Idea[], given: Omit<IdeaSources, "readme" | "projects">): string {
  const own = new Set(candidates.map(({ title }) => title))
  const listed = candidates.map(({ id, title, description }) => [`${id}. ${title}`, trim(description)].filter(Boolean).join("\n"))
  const known = (given.known ?? []).filter((title) => !own.has(title))
  return filled(SCORE_PROMPT, {
    scope: scopeSaid(given.project ?? ""),
    rubric: RUBRIC,
    language: given.language ?? "English",
    ideas: listed.join("\n\n"),
    sections: sections({ ...given, known }, SCORING, "Other ideas"),
  })
}

/** What a call with this prompt may cost, in dollars: four characters to a token. */
export function ideaEstimate(prompt: string): number {
  return SCORE_OVERHEAD_USD + (Array.from(prompt).length / 4) * SCORE_USD_PER_TOKEN
}

// -- what it answered ------------------------------------------------------------

type Entry = Record<string, unknown>

const isEntry = (value: unknown): value is Entry => typeof value === "object" && value !== null && !Array.isArray(value)

/** The widest array that reads as one, so that a fence or a sentence around it costs nothing. */
function arrayIn(answer: string): unknown[] {
  for (let start = answer.indexOf("["); start >= 0; start = answer.indexOf("[", start + 1)) {
    for (let end = answer.lastIndexOf("]"); end > start; end = answer.lastIndexOf("]", end - 1)) {
      try {
        const value: unknown = JSON.parse(answer.slice(start, end + 1))
        if (Array.isArray(value)) return value
      } catch {
        // Not that far: up to the bracket before.
      }
    }
  }
  return []
}

const entriesIn = (answer: string): Entry[] => arrayIn(answer).filter(isEntry)

/** A value on one line; nothing for what is no text. */
function line(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? flat(said(value)) : ""
}

function checks(value: unknown): string[] {
  const listed: unknown[] = Array.isArray(value) ? value : typeof value === "string" ? [value] : []
  return listed.map(line).filter(Boolean).slice(0, 6)
}

/** A few short lines: a card, not a page. */
function descriptionOf(value: unknown): string {
  if (typeof value !== "string") return ""
  const kept = lines(value).map(flat).filter(Boolean).slice(0, DESCRIPTION_LINES)
  return trim(head(kept.join("\n"), DESCRIPTION_LIMIT))
}

/** One line of a reason, no longer than a card holds. */
export const scoreReason = (value: unknown): string => head(line(value), DESCRIPTION_LIMIT)

export const ideaTitle = (value: unknown): string => trim(head(line(value), IDEA_TITLE_LIMIT))

/** One of the four categories, or "": never a guess at what was meant. */
export function categoryOf(value: unknown): string {
  return IDEA_CATEGORIES.find((one) => one === line(value).toLowerCase()) ?? ""
}

/** A project cannot propose a new project inside itself: there, everything is a ticket. */
export function ideaKind(value: unknown, project: string): IdeaKind {
  return !project && line(value).toLowerCase() === "project" ? "project" : "ticket"
}

/** What a person wrote, its line breaks kept. */
export function ideaWritten(text: string): string {
  return trim(head(lines(trim(text)).map((one) => one.trimEnd()).join("\n"), WRITTEN_LIMIT))
}

/** A score from 0 to 100, bounded; null for whatever is not a number: `true` is no 1. */
export function scoreOf(value: unknown): number | null {
  const text = typeof value === "string" ? trim(trim(value).replace(/\/100$/, "")) : null
  const number = text === null ? value : text ? Number(text) : Number.NaN
  if (typeof number !== "number" || Number.isNaN(number)) return null
  return round(Math.max(0, Math.min(100, number)))
}

/** Green, orange or red by the two thresholds; "" for an idea not scored. */
export function toneOf(score: number | null): "" | "green" | "orange" | "red" {
  if (score === null) return ""
  if (score >= GREEN) return "green"
  return score >= ORANGE ? "orange" : "red"
}

/** The ideas, out of whatever the session actually said. One with no title is dropped. */
export function parseIdeas(answer: string, project: string): ProposedIdea[] {
  return entriesIn(answer).flatMap((entry) => {
    const title = ideaTitle(entry["title"])
    if (!title) return []
    return {
      title,
      description: descriptionOf(entry["description"]),
      kind: ideaKind(entry["kind"], project),
      category: categoryOf(entry["category"]),
      score: scoreOf(entry["score"]),
      detail: {
        where: line(entry["where"]),
        done: checks(entry["done"]),
        out: checks(entry["out"]),
        score_reason: scoreReason(entry["score_reason"]),
      },
    }
  })
}

/** The scores the light model gave, by idea: those it was asked for, and valid, only. */
export function parseScores(answer: string, asked: readonly number[]): Map<number, { score: number; reason: string }> {
  const scores = new Map<number, { score: number; reason: string }>()
  for (const entry of entriesIn(answer)) {
    const [, id] = /^(\d+)\.*$/.exec(line(entry["id"])) ?? []
    const score = scoreOf(entry["score"])
    if (id && asked.includes(Number(id)) && score !== null) {
      scores.set(Number(id), { score, reason: scoreReason(entry["score_reason"]) })
    }
  }
  return scores
}

// -- never twice -------------------------------------------------------------------

const ITS_WORDS = new RegExp(`[${WORD}]+`, "gu")
const wordsOf = (title: string): string[] => unaccented(casefold(title)).match(ITS_WORDS) ?? []

/** Whether two titles are one idea said twice. */
export function similarIdeas(one: string, other: string): boolean {
  const [a, b] = [wordsOf(one), wordsOf(other)]
  if (a.length === 0 || b.length === 0) return false
  if (similarity(a.join(" "), b.join(" ")) >= SIMILAR) return true
  // Words of three letters or more: "a", "de", "un" say nothing of the idea.
  const [left, right] = [a, b].map((words) => new Set(words.filter((word) => Array.from(word).length > 2)))
  if (!left?.size || !right?.size) return false
  const shared = [...left].filter((word) => right.has(word)).length
  return shared / (left.size + right.size - shared) >= SAME_WORDS
}

/** The candidates worth keeping, and those already said — by what is known, or by one before them. */
export function freshIdeas(candidates: readonly ProposedIdea[], known: readonly string[]) {
  const seen = known.filter((title) => trim(title))
  const [kept, dropped]: ProposedIdea[][] = [[], []]
  for (const candidate of candidates) {
    const again = seen.some((title) => similarIdeas(candidate.title, title))
    if (!again) seen.push(candidate.title)
    ;(again ? dropped : kept)?.push(candidate)
  }
  return { kept: kept ?? [], dropped: dropped ?? [] }
}

// -- the draft a kept idea becomes ---------------------------------------------------

interface Draft {
  what: string
  where: string
  done: readonly string[]
  out: readonly string[]
}

function draft(voice: Voice, { what, where, done, out }: Draft): string {
  const parts = [`## ${voice.say("idea-what")}\n\n${trim(what)}`]
  if (trim(where)) parts.push(`## ${voice.say("idea-where")}\n\n${trim(where)}`)
  if (done.length > 0) parts.push(`## ${voice.say("idea-done")}\n\n${done.map((one) => `- [ ] ${one}`).join("\n")}`)
  if (out.length > 0) parts.push(`## ${voice.say("idea-out")}\n\n${bullets(out)}`)
  return `${parts.join("\n\n")}\n`
}

/** The ticket a kept idea is written as, opened by the reason it was kept. */
export function ideaBody({ title, description, detail }: ProposedIdea, voice: Voice): string {
  const [where, done, out] = [said(detail["where"]), listOf(detail["done"]), listOf(detail["out"])]
  return draft(voice, { what: trim(description) || title, where, done, out })
}

/** The first ticket of a project an idea created: frame it. */
export function framingBody({ description }: ProposedIdea, voice: Voice): string {
  const what = [trim(description), voice.say("idea-frame-what")].filter(Boolean).join("\n\n")
  return draft(voice, { what, where: voice.say("idea-frame-where"), done: [voice.say("idea-frame-done")], out: [voice.say("idea-frame-out")] })
}
