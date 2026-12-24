/**
 * The self-review: a second reading of a branch, before anybody else's — `review.py`.
 *
 * Once the session has committed and before the push, a session of its own reads the diff
 * against the ticket and says `REVIEW: ok`, or what it finds blocking.
 *
 * **A stranger reads, the author fixes.** The reader starts with nothing but the ticket and
 * the diff, in plan mode, so that it never becomes a second author. What it finds goes back
 * to the ticket's own session, which knows why every line is there.
 *
 * **Once, and the pull request opens whatever happens.** A review that could send the work
 * back again and again would be a loop the ticket pays for. What was fixed and what was left
 * is said in the pull request; a review that cannot be read is as if it had not been asked.
 */

import { readdirSync, readFileSync, statSync } from "node:fs"
import { basename, extname, join, parse } from "node:path"

import { allowedEffort, allowedModel, type Effort, knownEffort, lines, shortId, trim, type Voice } from "@ponos/core"
import { enter, logFile, openToOthers, privateDir, stateDir, tighten } from "@ponos/db"

import { AGENTS_FILE, CLAUDE_FILE } from "./agent-files.ts"
import type { Desk } from "./desk.ts"
import { branchDiff } from "./git/repository.ts"
import type { Job, Outcome } from "./session/outcome.ts"

/** Past it, a review is one of the whole repository, and its fixes a second ticket. */
export const MOST_POINTS = 8
/** What the reader is handed; the rest it reads in the worktree. */
export const DIFF_LIMIT = 80_000
const INSTRUCTIONS_LIMIT = 20_000
const CAPTURES = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".webm", ".mp4"])
export const MOST_CAPTURES = 30

/** With whatever Markdown a session puts around a line: `**REVIEW: ok**`, `> REVIEW: blocking`. */
const VERDICT = /^[\s*#>`_]*REVIEW\s*:\s*[*`_]*\s*([A-Za-z-]+)/i
const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+(.+?)\s*$/
/** `path: reason`, `path — reason`. */
const NAMED = /^`?([^\s`:]+?)`?\s*(?::|—|–|\s-\s)\s*(.+)$/
const SAID = /^[\s*#>`_-]*(FIXED|LEFT)\s*:\s*[*`_]*\s*(.+?)\s*$/i

/** One thing a review found blocking. */
export interface Point {
  /** "" when it is about none in particular. */
  file: string
  reason: string
}

export function pointText({ file, reason }: Point): string {
  return file ? `\`${file}\`: ${reason}` : reason
}

function pointOf(said: string): Point {
  const text = trim(said)
  const [, file = "", reason = ""] = NAMED.exec(text) ?? []
  return /[/.]/.test(file) ? { file, reason: trim(reason) } : { file: "", reason: text }
}

/**
 * What a review said: no point for `REVIEW: ok`, its points otherwise, null when it gave no
 * verdict. The last verdict counts. One that is not `ok` and names nothing is none: there is
 * nothing to hand back, and nothing says the branch is fine.
 */
export function verdict(answer: string): Point[] | null {
  const all = lines(answer)
  const at = all.findLastIndex((line) => VERDICT.test(line))
  if (at < 0) return null
  if (VERDICT.exec(all[at] ?? "")?.[1]?.toLowerCase() === "ok") return []
  const after = all.slice(at + 1).filter((line) => trim(line))
  const bullets = after.flatMap((line) => BULLET.exec(line)?.[1] ?? [])
  const points = (bullets.length > 0 ? bullets : after).map(pointOf).slice(0, MOST_POINTS)
  return points.length > 0 ? points : null
}

/** What the session handed the points says it did of them. */
export interface Fixes {
  fixed: string[]
  left: string[]
}

export function fixes(answer: string): Fixes {
  const found: Fixes = { fixed: [], left: [] }
  for (const line of lines(answer)) {
    const [, word = "", what = ""] = SAID.exec(line) ?? []
    if (word) found[word.toUpperCase() === "FIXED" ? "fixed" : "left"].push(what)
  }
  return found
}

/** A review with something to say, and what became of it. */
export interface Reviewed extends Fixes {
  points: readonly Point[]
  /** Whether the session handed the points got to its end. */
  finished: boolean
  /** Its own summary, for when it says of no point what it did. */
  summary?: string
}

const listed = (items: readonly string[]): string[] => items.map((item) => `- ${item}`)

/** The « Review » section of the pull request. */
export function section(voice: Voice, { points, fixed, left, finished, summary = "" }: Reviewed): string {
  const count = voice.count(points.length, "point")
  const said = [
    voice.say("review-heading"),
    "",
    voice.say(finished ? "review-intro" : "review-intro-unfinished", { points: count }),
    "",
    voice.say("review-raised"),
    ...listed(points.map(pointText)),
  ]
  if (!finished) return said.join("\n")
  if (fixed.length > 0) said.push("", voice.say("review-fixed"), ...listed(fixed))
  if (left.length > 0) said.push("", voice.say("review-left"), ...listed(left))
  if (fixed.length + left.length === 0 && trim(summary)) {
    said.push("", voice.say("review-answer", { summary: trim(summary) }))
  }
  return said.join("\n")
}

/** The review's line in the ticket's report. */
export function note(voice: Voice, { points, fixed, left, finished }: Reviewed): string {
  const count = voice.count(points.length, "point")
  if (!finished) return voice.say("review-unfinished", { points: count })
  if (fixed.length + left.length === 0) return voice.say("review-untold", { points: count })
  return voice.say("review-told", { points: count, fixed: fixed.length, left: left.length })
}

/** The repository's own instructions: `AGENTS.md` first, the one that counts where there are both. */
export function instructions(worktree: string): string {
  for (const name of [AGENTS_FILE, CLAUDE_FILE]) {
    try {
      return readFileSync(join(worktree, name), "utf8").slice(0, INSTRUCTIONS_LIMIT)
    } catch {
      // The next one, then.
    }
  }
  return ""
}

// -- screenshots ---------------------------------------------------------------

/** Where a session is asked to leave its screenshots: beside the state, never in the branch. */
export function capturesDir(worktree: string): string {
  return join(stateDir(), "captures", basename(worktree))
}

/** The same, made before the session is told of it: made by itself, it would follow the umask. */
export function openCaptures(worktree: string): string {
  return privateDir(capturesDir(worktree))
}

/** Take back what the umask gave to others on what the session saved there. */
export function closeCaptures(worktree: string): void {
  for (const path of openToOthers(capturesDir(worktree))) tighten(path)
}

const two = (value: number): string => String(value).padStart(2, "0")

function dated(path: string): string {
  const at = statSync(path).mtime
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
  return `${path} (${day} ${two(at.getHours())}:${two(at.getMinutes())})`
}

/** The screenshots of a folder, each with its date: an earlier attempt's may still be there. */
export function captures(folder: string): string[] {
  try {
    const found = readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((name) => CAPTURES.has(extname(name).toLowerCase()))
      .map((name) => join(folder, name))
      .filter((path) => statSync(path, { throwIfNoEntry: false })?.isFile())
      .toSorted()
    const shown = found.slice(0, MOST_CAPTURES).map(dated)
    const more = found.length - shown.length
    return more > 0 ? [...shown, `and ${more} more in ${folder}`] : shown
  } catch {
    return []
  }
}

// -- the pass --------------------------------------------------------------------

/** The local CI as the reader is told of it: it runs nothing itself. */
export type CiSaid =
  | { ran: false; why: string }
  | { ran: true; ok: boolean; command: string; code: number; seconds: number; timedOut: boolean; tail: string }

/** What the reader is handed: facts, which the prompt (PON-875) puts into words. */
export interface Reading {
  base: string
  diff: string
  /** Whether the diff was cut. */
  cut: boolean
  most: number
  instructions: string
  ci: CiSaid
  captures: string[]
  model: string
  effort: Effort | ""
  log: string
}

/** What the ticket's session is handed back. */
export interface PickUp {
  session: string
  points: string[]
  model: string
  effort: Effort | ""
  log: string
}

/** What a review asks of the sessions and of the local CI. Both sessions are paid by the ticket. */
export interface ReviewDesk extends Desk {
  /** Run the project's CI on the branch, red or green; its output without the vault's keys. */
  ciBeforeReview: (job: Job) => Promise<CiSaid>
  /** A session of its own, in plan mode: a reader that can write is a second author. */
  readBranch: (job: Job, reading: Reading) => Promise<Outcome>
  /** The ticket's session carried on, with everything it was first started with. */
  pickUp: (job: Job, handed: PickUp) => Promise<Outcome>
  /** File a session under another folder, where `claude --resume` looks for it. */
  relocate: (session: string, folder: string) => void | Promise<void>
}

/** Whether a branch of that project is read before its push: its own word, else the file's. */
export function isReviewed({ settings, config }: Pick<Desk, "settings" | "config">, project: string): boolean {
  return settings.selfReview(project) ?? config.runner.self_review
}

const beside = (log: string, what: string): string => {
  const { dir, name, ext } = parse(log)
  return join(dir, `${name}-${what}${ext}`)
}

/**
 * The branch reviewed, and its session picked up once on what was found blocking. Returns
 * the ticket's session as it now stands, with what both cost, and leaves on the job what the
 * pull request and the report say. `stopped` when it was ended from the console meanwhile.
 */
export async function selfReview(desk: ReviewDesk, job: Job, outcome: Outcome): Promise<Outcome> {
  const { runner } = desk.config
  if (!isReviewed(desk, job.project.page_id)) return outcome
  const diff = await branchDiff(job.workdir, job.base)
  if (!trim(diff)) return outcome
  const log = job.log || logFile(stateDir(), shortId(job.ticket.id))
  const own = job.model || job.agent.model || runner.model
  const model = allowedModel(runner.review_model || own)
  const ci = await desk.ciBeforeReview(job)
  enter(desk.board, job.ticket.id, "review", model)
  desk.say(`    · self-review on ${model || "the default model"}`)
  const read = await desk.readBranch(job, {
    base: job.base,
    diff: diff.slice(0, DIFF_LIMIT),
    cut: diff.length > DIFF_LIMIT,
    most: MOST_POINTS,
    instructions: instructions(job.workdir),
    ci,
    captures: captures(capturesDir(job.workdir)),
    model,
    // The ticket's effort was weighed for the ticket's model, not for another.
    effort: runner.review_model ? "" : allowedEffort(knownEffort(job.effort)),
    log: beside(log, "review"),
  })
  const paid = { ...outcome, cost: outcome.cost + read.cost, seconds: outcome.seconds + read.seconds }
  if (read.stopped) return { ...paid, stopped: true }
  const points = read.ok ? verdict(read.answer) : null
  if (!points) {
    desk.say("    · self-review gave no verdict — the pull request opens without it")
    return paid
  }
  if (points.length === 0) {
    desk.say("    · self-review: nothing blocking")
    job.notes.push(desk.voice.say("review-ok"))
    return paid
  }
  desk.say(`    ↻ self-review: ${points.length} blocking — asking session ${outcome.session} to deal with them`)
  const fix = await pickedUp(desk, job, {
    session: outcome.session,
    points: points.map(pointText),
    model: allowedModel(own),
    effort: allowedEffort(knownEffort(job.effort)),
    log: beside(log, "review-fix"),
  })
  // The summary stays the first half's: the review is a note of the report.
  const total = {
    ...paid,
    cost: paid.cost + fix.cost,
    seconds: paid.seconds + fix.seconds,
    turns: paid.turns + fix.turns,
    caveats: [...paid.caveats, ...fix.caveats],
  }
  if (fix.stopped) return { ...total, stopped: true }
  const told = fix.ok ? fixes(fix.answer) : { fixed: [], left: [] }
  const reviewed = { ...told, points, finished: fix.ok, summary: fix.summary }
  job.review = section(desk.voice, reviewed)
  job.notes.push(note(desk.voice, reviewed))
  return total
}

/** Filed under the project once it ended, a session is brought back beside its worktree for this. */
async function pickedUp(desk: ReviewDesk, job: Job, handed: PickUp): Promise<Outcome> {
  enter(desk.board, job.ticket.id, "session", "review")
  await desk.relocate(handed.session, job.workdir)
  try {
    return await desk.pickUp(job, handed)
  } finally {
    if (job.sessionHome) await desk.relocate(handed.session, job.sessionHome)
  }
}
