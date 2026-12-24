/**
 * A ticket's page, in parts: the mission somebody wrote, its result, and what was
 * done — `ticket_page.py`.
 *
 * Every session used to append a block to the end of the page, and a ticket run three
 * times ended on three of them: nobody could tell what stood done. So a page has a
 * shape, the same for every ticket:
 *
 * - **Mission** — written by a person, or by the agent that created the ticket. The
 *   runner never rewrites it, and it is the only part a session is given.
 * - **Result** — the deliverable, when there is one.
 * - **What was done** — the runner's, written at the end of every session and
 *   *replaced* each time, never stacked, with one line per session under it.
 *
 * The last part is found by its heading, in either language, and runs to the end of
 * the page. A page without it is all mission — which is what a ticket written by hand
 * without the template reads as.
 */

import { prose } from "./question.ts"
import { extractResult } from "./results.ts"
import type { Phrase } from "./said.ts"
import { casefold, flat, lines, said, trim, trimEnd } from "./text.ts"
import { parseTimestamp } from "./timestamps.ts"
import { every, type Voice } from "./voice.ts"

// Reading accepts every language: a board keeps what was written the day before
// `runner.language` changed.
export const MISSION_HEADINGS = every("page-mission")
export const DONE_HEADINGS = every("page-done")
export const RESULT_HEADINGS = every("page-result-heading")
export const HISTORY_HEADINGS = every("page-history")

/** One to three hashes: the board's three levels of heading. */
const HEADING = /^#{1,3}\s+(.+?)\s*#*\s*$/

/** The mark of each ending a run can come to, at the head of its history line. */
const ENDINGS = new Map([
  ["done", "✅"],
  ["blocked", "🙋"],
  ["failed", "⚠️"],
  ["waiting", "⏸️"],
  ["interrupted", "⏸️"],
  ["requeued", "↩️"],
  ["network-retry", "↩️"],
  ["stopped", "⏹️"],
])

/**
 * “### 2. Ce qui a été fait :” and “## Ce qui a été fait” are one heading: the level,
 * a number in front and a colon behind are how somebody wrote it, not what it says.
 */
function folded(title: string): string {
  const bared = trim(trim(title), "*_ ").replace(/^\s*\d+[.)]\s*/, "")
  return casefold(flat(trimEnd(bared, " :")))
}

/** Whether a line of Markdown is a heading saying one of these titles. */
export function isHeading(line: string, titles: readonly string[]): boolean {
  const found = HEADING.exec(trim(line))?.[1]
  return found !== undefined && titles.some((title) => folded(title) === folded(found))
}

/** `text` before the first heading saying one of `titles`, and after it. */
function cut(text: string, titles: readonly string[]): [string, string] {
  const all = lines(text)
  const index = all.findIndex((line) => isHeading(line, titles))
  if (index < 0) return [trim(text), ""]
  return [trim(all.slice(0, index).join("\n")), trim(all.slice(index + 1).join("\n"))]
}

/** A page read as its parts. */
export interface PageParts {
  mission: string
  /** The ticket's deliverable, between the mission and the journal when it has one. */
  result: string
  /** Everything under « What was done »: the journal. */
  done: string
  /** The last session's report: the journal, without its history. */
  report: string
  /** The history's lines, oldest first, without their bullets. */
  history: string[]
}

/**
 * A page's text, as its parts. The mission's own heading is dropped when it opens the
 * page: it is the format's, not the person's.
 */
export function splitPage(text: string): PageParts {
  const [above, done] = cut(text, DONE_HEADINGS)
  const [whole, result] = cut(above, RESULT_HEADINGS)
  const [first, ...rest] = lines(whole)
  const mission = first && isHeading(first, MISSION_HEADINGS) ? trim(rest.join("\n")) : whole
  const [report, history] = cut(done, HISTORY_HEADINGS)
  return {
    mission,
    result,
    done,
    report,
    history: lines(history)
      .map((line) => trim(trim(line).replace(/^- /, "")))
      .filter(Boolean),
  }
}

/** What a session is told of its ticket's page: the mission, and nothing else. */
export function missionOf(text: string): string {
  return splitPage(text).mission
}

/**
 * The page of a new ticket: both headings, the mission under the first. The second
 * says what will come there rather than stay empty: a heading with nothing under it
 * reads as something that went missing.
 */
export function pageTemplate(voice: Voice, mission = ""): string {
  return (
    `## ${voice.say("page-mission")}\n\n${trim(mission)}\n\n` +
    `## ${voice.say("page-done")}\n\n*${voice.say("page-done-empty")}*`
  ).replaceAll("\n\n\n\n", "\n\n")
}

/** « What was done » as the runner writes it: its heading, the report, the history. */
export function doneSection(voice: Voice, report: string, history: readonly string[]): string {
  const parts = [`## ${voice.say("page-done")}`, trim(report) || `*${voice.say("page-done-empty")}*`]
  if (history.length > 0) {
    parts.push(`### ${voice.say("page-history")}`, history.map((line) => `- ${line}`).join("\n"))
  }
  return parts.join("\n\n")
}

const STATUS_PHRASES: Readonly<Record<string, Phrase>> = {
  done: "page-status-done",
  blocked: "page-status-blocked",
  failed: "page-status-failed",
  waiting: "page-status-waiting",
  interrupted: "page-status-interrupted",
  requeued: "page-status-requeued",
  stopped: "page-status-stopped",
}

/**
 * What one session did, in the fixed order somebody reads it: the result in one
 * sentence, the pull request, the session's own report, and the lines it could not
 * check. The fields a blocked session writes for its question are not repeated: the
 * question is in the comments, where it is answered.
 */
export function pageReport(
  voice: Voice,
  given: {
    status: string
    summary?: string
    pullRequest?: string
    answer?: string
    caveats?: readonly string[]
  },
): string {
  const { status, summary = "", pullRequest = "", answer = "", caveats = [] } = given
  const result = trim(summary) || voice.say(STATUS_PHRASES[status] ?? "page-status-other")
  const parts = [
    voice.say("page-result", { text: `${ENDINGS.get(status) ?? "•"} ${voice.brief(result, 300)}` }),
  ]
  if (pullRequest) parts.push(voice.say("page-pull-request", { url: pullRequest }))
  // The result has a part of its own: the report keeps what is around it.
  const told = prose(extractResult(answer).rest)
  if (told) parts.push(told)
  if (status === "blocked") parts.push(`*${voice.say("page-question-in-comments")}*`)
  if (caveats.length > 0) {
    parts.push(`**${voice.say("page-to-check")}**\n\n${caveats.map((line) => `- ${line}`).join("\n")}`)
  }
  return parts.join("\n\n")
}

/** What the history reads of a run of the journal. */
export interface PastRun {
  started_at?: string | null
  ended_at?: string | null
  status?: string | null
  cost_usd?: number | null
  reason?: string | null
  ticket?: string | null
}

function two(value: number): string {
  return String(value).padStart(2, "0")
}

/** `2026-09-14 09:12`, by this machine's clock. */
function wallClock(moment: Date): string {
  const date = [String(moment.getFullYear()).padStart(4, "0"), two(moment.getMonth() + 1), two(moment.getDate())]
  return `${date.join("-")} ${two(moment.getHours())}:${two(moment.getMinutes())}`
}

/**
 * One session of the run journal, as a line of the history: date, duration, cost,
 * result, and the way to its steps when the console has an address.
 */
export function historyLine(voice: Voice, run: PastRun, console = ""): string {
  const started = parseTimestamp(run.started_at, "local")
  const ended = parseTimestamp(run.ended_at, "local")
  const parts: string[] = []
  if (started) parts.push(wallClock(started))
  if (started && ended) parts.push(voice.minutes((ended.getTime() - started.getTime()) / 1000))
  if (typeof run.cost_usd === "number" && run.cost_usd > 0) parts.push(voice.money(run.cost_usd))
  const reason = voice.brief(said(run.reason), 120)
  parts.push(trim(`${ENDINGS.get(run.status ?? "") ?? "•"} ${reason}`))
  if (console && run.ticket) {
    const address = `${trimEnd(console, "/")}/?view=console/tickets/read/${run.ticket}&tab=live`
    parts.push(`[${voice.say("page-session")}](${address})`)
  }
  return parts.join(" · ")
}
