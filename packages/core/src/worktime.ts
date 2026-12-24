/**
 * How long Ponos worked on a ticket, with the clock stopped while it waited — `worktime.py`.
 *
 * The time since a ticket was made holds the wait in Ready, the hours a question stood
 * unanswered and the days of a review, which is the reviewer's time. So the figure is built
 * from the runs the journal keeps, and a ticket with no run says so rather than showing a
 * zero. The gap after a run is a pause when what the run came to names one; a run nobody
 * closed is cut at its last step, since a clock left running on a dead session would be the
 * false figure this is here to avoid.
 */

import { causeOf, knownBlock } from "./blocks.ts"
import { round } from "./text.ts"
import { parseTimestamp } from "./timestamps.ts"

/** An unclosed run is live while its last step is this recent, in milliseconds. */
const STALE = 30 * 60_000
/** The columns a ticket can sit in while the clock is stopped on a pause; elsewhere it is somebody else's time. */
const WAITING = ["blocked", "failed", "ready", "draft", "progress"]

export type PauseReason = "" | "question" | "blocked" | "credit"

/** A run as an interval, as the journal reads it. */
export interface WorkedSpan {
  start: string
  end: string | null
  status: string | null
  code: string
  last: string
}

/** Why the clock stops after this run, "" when it does not. */
function pauseAfter({ status, code }: WorkedSpan): PauseReason {
  if (status === "waiting") return "credit"
  if (status !== "blocked" && status !== "failed") return ""
  const known = knownBlock(code)
  return known && causeOf(known).family === "question" ? "question" : "blocked"
}

/** The clock of a ticket as of `now`, in seconds; null when no run was ever made for it. */
export function workTime(spans: readonly WorkedSpan[], column: string, now = new Date()) {
  const runs = spans
    .flatMap((span) => {
      const start = parseTimestamp(span.start)?.getTime()
      return start === undefined ? [] : [{ start, span }]
    })
    .toSorted((one, other) => one.start - other.start)
  let [work, paused, running] = [0, 0, false]
  let before: { end: number; pause: PauseReason } | undefined
  for (const { start, span } of runs) {
    const last = parseTimestamp(span.last)?.getTime() ?? start
    const closed = parseTimestamp(span.end)?.getTime()
    running = closed === undefined && column === "progress" && now.getTime() - last < STALE
    const end = running ? now.getTime() : Math.max(closed ?? last, start)
    if (before && start > before.end && before.pause) paused += start - before.end
    // Two runs that overlap are one stretch of work, not two.
    const from = Math.max(start, before?.end ?? start)
    const to = Math.max(end, from)
    work += to - from
    before = { end: to, pause: pauseAfter(span) }
  }
  if (!before) return null
  const pause = !running && WAITING.includes(column) ? before.pause : ""
  if (pause) paused += Math.max(0, now.getTime() - before.end)
  return { work: round(work / 1000), paused: round(paused / 1000), sessions: runs.length, running, pause }
}
