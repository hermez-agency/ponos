/** What a session that has ended did, read from its last event and its stderr. */

import { closeSync, fstatSync, openSync, readSync } from "node:fs"

import { caveatsOf, lessonOf, lines, memoriesOf, parseQuestion, trim, trimEnd, trimStart } from "@ponos/core"

import { OUTCOME, type Outcome } from "./outcome.ts"
import { isApiCut, isSignedOut, LONGEST_WAIT, quotaReturns } from "./refusals.ts"
import { type StreamEvent, textOf } from "./stream.ts"

const lastOf = (text: string, count: number): string => Array.from(text).slice(-count).join("")

/** The lines that say how it ended, without the Markdown around them, the last one first. */
function results(answer: string): string[] {
  return lines(answer)
    .toReversed()
    .map((line) => trimEnd(trimStart(trim(line), "*# "), "*"))
    .filter((line) => line.toUpperCase().startsWith("RESULT:"))
    .map((line) => trim(line))
}

const said = (result: string): string => trim(result.slice("RESULT:".length))

/** "ok", "blocked", or "" for a session that just stopped. The last RESULT line counts. */
export function verdictOf(answer: string): "ok" | "blocked" | "" {
  for (const result of results(answer)) {
    const word = said(result).toLowerCase()
    if (word.startsWith("blocked")) return "blocked"
    if (word.startsWith("ok")) return "ok"
  }
  return ""
}

/** The RESULT line without its verdict, which the ticket's status says; else the end of the answer. */
export function summaryOf(answer: string): string {
  const [result] = results(answer)
  if (result === undefined) return trim(lastOf(answer, 500))
  return trim(said(result).replace(/^(?:blocked|ok)/i, ""), " —-:") || result
}

/** The end of what the CLI wrote on its standard error. */
export function tailOf(path: string, limit = 500): string {
  try {
    const descriptor = openSync(path, "r")
    try {
      const size = Math.min(fstatSync(descriptor).size, limit * 4)
      const read = Buffer.alloc(size)
      readSync(descriptor, read, 0, size, fstatSync(descriptor).size - size)
      return trim(lastOf(read.toString(), limit))
    } finally {
      closeSync(descriptor)
    }
  } catch {
    return ""
  }
}

export interface Ended {
  /** Its `result` event, null for a session cut before it. */
  final: StreamEvent | null
  /** What it said on the way. */
  texts: readonly string[]
  session: string
  log: string
  stderr: string
  seconds: number
  code: number
  interrupted: boolean
  timedOut: boolean
  timeoutMinutes: number
}

export function outcomeOf(ended: Ended): Outcome {
  const { final, texts, code, seconds, log, interrupted, timedOut } = ended
  const spoken = trim(texts.join("\n"))
  const known: Outcome = {
    ...OUTCOME,
    session: ended.session,
    log,
    seconds,
    code,
    resulted: final !== null,
    // Cut or not, what it spent was spent.
    cost: Number(final?.["total_cost_usd"]) || 0,
    turns: Math.trunc(Number(final?.["num_turns"]) || 0),
  }
  // A stop that crossed the session's last word is no stop: the answer had arrived.
  if (interrupted && !final) return { ...known, answer: spoken, error: "stopped", stopped: true }
  if (timedOut) return { ...known, error: `session killed after ${ended.timeoutMinutes} min`, timedOut }

  const answer = trim(textOf(final?.["result"]) || spoken)
  const overBudget = final?.["subtype"] === "error_max_budget_usd"
  const failed = !overBudget && (Boolean(final?.["is_error"]) || (code !== 0 && !interrupted))
  const blocked = overBudget || verdictOf(answer) === "blocked"
  const ok = !failed && !blocked
  // Read on a failure only, in the answer and in stderr: the CLI says it in whichever it was
  // writing to, and a session that talks about usage limits must not put the runner to sleep.
  const tail = failed ? tailOf(ended.stderr) : ""
  const evidence = failed ? `${answer}\n${tail}` : answer
  const signedOut = failed && isSignedOut(evidence)
  const resetsAt = signedOut ? Date.now() / 1000 + LONGEST_WAIT : failed ? quotaReturns(evidence) : 0
  return {
    ...known,
    ok,
    blocked,
    session: textOf(final?.["session_id"]) || ended.session,
    summary: summaryOf(answer),
    answer,
    error: failed ? lastOf(answer, 800) || tail || `claude exited with code ${code}` : "",
    exhausted: resetsAt > 0,
    resetsAt,
    signedOut,
    overBudget,
    question: blocked && !overBudget ? parseQuestion(answer) : null,
    caveats: ok ? caveatsOf(answer) : [],
    lesson: ok ? lessonOf(answer) : "",
    memories: ok ? memoriesOf(answer) : [],
    // A long answer that merely mentions a cut is a session that talked about it.
    network: !resetsAt && !overBudget && (failed || (blocked && answer.length < 1200)) && isApiCut(evidence),
  }
}

const LOST = /no conversation found|session .{0,80}not found|could not (?:be )?(?:find|found|resume)/i

/**
 * Whether it failed because there was no conversation to resume: the one failure a fresh
 * session repairs. Narrow on purpose — a failure read as this one runs its ticket twice.
 */
export function isLost({ error }: Outcome): boolean {
  return LOST.test(error)
}

/** Whether it was ended by a signal nobody on our side sent, straight or relayed by a shell. */
export function isSignalled({ ok, blocked, stopped, timedOut, code }: Outcome): boolean {
  return !(ok || blocked || stopped || timedOut) && (code < 0 || code === 137 || code === 143)
}

/** Whether it ended on a RESULT line, whichever way. */
export function isConcluded({ answer }: Outcome): boolean {
  return verdictOf(answer) !== ""
}
