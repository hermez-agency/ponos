/**
 * What a session is started for, and how it ended — `ticket.Job` and `session.Outcome`.
 *
 * The session's id is drawn before it is launched, so it is known even when the session dies
 * halfway: `claude --resume <id>` reopens the conversation where it stopped, which makes a
 * failure something to repair rather than to redo.
 */

import type { Agent, Project, Question } from "@ponos/core"
import type { TicketRecord } from "@ponos/db"

export interface Outcome {
  ok: boolean
  /** It stopped on a question rather than on a failure. */
  blocked: boolean
  session: string
  summary: string
  log: string
  answer: string
  error: string
  cost: number
  turns: number
  seconds: number
  /** The quota is spent, until then (seconds since the epoch): it never got to start. */
  exhausted: boolean
  resetsAt: number
  signedOut: boolean
  /** Ended by whoever started it, on purpose. */
  stopped: boolean
  overBudget: boolean
  /** What a blocked session asked, in parts; null when it wrote only its RESULT line. */
  question: Question | null
  /** What it could not check, for whoever reviews it. */
  caveats: readonly string[]
  /** Cut by the network or the API being away: neither a question nor a failure. */
  network: boolean
  /** Why it is believed to have been killed from outside. */
  killed: string
  /** What it says it learned about the project, for its notes. */
  lesson: string
  /** The facts it proposes to remember, as it wrote them. */
  memories: readonly string[]
  /** How the process ended: negative for a signal. */
  code: number
  /** Whether it got as far as its own last event: without one it was cut, it did not fail. */
  resulted: boolean
  timedOut: boolean
}

export const OUTCOME: Outcome = {
  ok: false,
  blocked: false,
  session: "",
  summary: "",
  log: "",
  answer: "",
  error: "",
  cost: 0,
  turns: 0,
  seconds: 0,
  exhausted: false,
  resetsAt: 0,
  signedOut: false,
  stopped: false,
  overBudget: false,
  question: null,
  caveats: [],
  network: false,
  killed: "",
  lesson: "",
  memories: [],
  code: 0,
  resulted: true,
  timedOut: false,
}

/** A ticket taken on: where it is worked, and what its session is told and given. */
export interface Job {
  ticket: TicketRecord
  project: Project
  /** "" for work that is no code. */
  branch: string
  base: string
  workdir: string
  /** The ticket's text, as the session reads it. */
  body: string
  session: string
  log: string
  /** Where the session is filed once it ended: the project's clone. */
  sessionHome: string
  model: string
  effort: string
  agent: Agent
  comments: readonly string[]
  /** What the report says besides the session's own words. */
  notes: string[]
  /** Whether it may push a branch and open a pull request: see `guards.ts`. */
  delivers: boolean
  secrets: Readonly<Record<string, string>>
  /** The test workers it is held to. */
  workers: number
  /** What the self-review raised and what became of it, for the pull request. */
  review: string
}

/** The session never began: no `claude` to start, or nowhere to start it. */
export class NotStarted extends Error {}
