/**
 * One recurring ticket as the runner reads it — `schedules.read`.
 *
 * Nothing here throws: a row somebody half filled in is one a pass steps over, and what makes
 * it unreadable is said in `problem`, which `doctor` names.
 */

import {
  type Cadence,
  cadenceOf,
  cadenceProblem,
  type Effort,
  knownEffort,
  parseTimestamp,
  priorityScore,
  type Property,
  PROPERTIES,
  said,
  trim,
} from "@ponos/core"

import { type Page, read } from "./page.ts"

export interface Schedule {
  page: Page
  name: string
  /** "" for one the runner does not know. */
  cadence: Cadence | ""
  at: string
  day: string
  active: boolean
  /** Null: never computed yet. */
  next: Date | null
  last: Date | null
  /** The last ticket it made, "" for none. */
  lastTicket: string
  project: string
  model: string
  /** Null when it says none: its tickets are born in the middle. */
  priority: number | null
  /** What its tickets are, "" for “let it be guessed”. */
  kind: string
  subtype: string
  /** Whether that goal still stands is asked when a ticket is born. */
  goal: string
  /** The `On` prompt every ticket is born with, as written. */
  on: string
  /** Their Force validated: "" inherits, "forced" or "free" decides. */
  validation: string
  effort: Effort | ""
  /** The workflow it launches instead of making a ticket. */
  workflow: string
  /** Why it cannot be acted on, "" when it can. */
  problem: string
}

/** A date as a person means it: a bare one is the start of that day here. Unreadable is no date. */
export function scheduledFor(value: unknown): Date | null {
  return parseTimestamp(value, "local")
}

export function readSchedule(page: Page): Schedule {
  const cell = (key: Property) => read(page, PROPERTIES[key])
  const text = (key: Property) => trim(said(cell(key)))
  const first = (key: Property) => {
    const related = cell(key)
    return Array.isArray(related) ? (related[0] ?? "") : ""
  }
  const recurring = { cadence: cadenceOf(text("cadence")), at: text("at"), day: text("day") }
  return {
    page,
    name: trim(page.title) || "(untitled schedule)",
    ...recurring,
    active: cell("active") === true,
    next: scheduledFor(cell("next_run")),
    last: scheduledFor(cell("last_run")),
    lastTicket: first("last_ticket"),
    project: first("project"),
    model: text("model"),
    priority: text("priority") ? priorityScore(cell("priority")) : null,
    kind: text("type"),
    subtype: text("subtype"),
    goal: first("goal"),
    on: said(cell("on")),
    validation: text("validation").toLowerCase(),
    effort: knownEffort(cell("effort")),
    workflow: text("workflow"),
    problem: cadenceProblem(recurring),
  }
}

/**
 * When the next ticket is born, as somebody reading the list understands it: none for a
 * schedule that is off or unreadable, *now* for one already due — never a moment in the past.
 */
export function upcomingOf({ active, problem, next }: Schedule, now: Date): Date | null {
  if (!active || problem || !next) return null
  return next > now ? next : now
}
