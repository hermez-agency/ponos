/**
 * The board's vocabulary: its columns, its types of ticket, its statuses — what
 * `config.py` calls `BoardNames`, and which no configuration may rename.
 */

import { casefold, said, trim } from "./text.ts"

// The board's columns, as `ponos.db` keeps them and every pass reads them.
//
// Fixed, and not a setting: a name somebody could change was a name every
// check, every fallback and every test had to read through a setting, for one
// spelling. The options of the selects are French where they are words —
// Rédaction, Amélioration, réussi — because that is the language the board is
// written in; the statuses are the board's short lowercase keywords.
export const PROPERTIES = {
  status: "statut",
  project: "Project",
  // Which machine took the ticket, as ponos@host. Not to be confused
  // with `role` below: this one is a runner, that one is a craft.
  agent: "Agent",
  pull_request: "Pull Request",
  session: "Session",
  // Optional. A database without them behaves exactly as before: the runner
  // skips a property the schema does not declare.
  model: "Model", // per-ticket model, overrides runner.model
  effort: "Effort", // per-ticket `claude --effort`, empty for its default: see effort.ts
  priority: "Priorité", // a score from 0 to 100: which ready ticket goes first
  cost: "Cost", // written back, in dollars
  duration: "Duration", // written back, in minutes
  // What the session is doing right now, rewritten every few seconds while it
  // runs and cleared when it ends. The board's live column.
  progress: "Progress",
  // A date here holds the ticket until that moment. It is a start gate, not a
  // deadline — "Due Date" said the opposite of what the runner does with it.
  due: "Scheduled",
  // Ticked while the subscription's window is spent under a ticket. A checkbox
  // and not an eighth column: what happened to that ticket is that *nothing*
  // happened to it, which is not a moment of its life — it is still ready, or
  // still validated, with a note saying why nobody has got to it yet. A column
  // would have said it left the board.
  waiting: "Waiting for credit", // checkbox: ticked while the credit is out
  // Ticked, the ticket's first session only plans, and the work waits for a
  // yes — see planning.py. An attribute too, for the same reason: the ticket
  // runs and asks like any other, and only what its session may do changes.
  plan: "Plan d'abord", // checkbox: plan first, then wait for a yes
  // What kind of work the ticket is — Code, Rédaction, Action externe or
  // Publication — which decides the road it takes. Optional, and empty is an
  // answer too: the runner works it out before running the ticket.
  type: "Type",
  // What kind of change a code ticket is — Bug, Feature, Amélioration… — as a
  // select, ignored on the other types. Empty, the runner fills it before the
  // ticket runs: from the title's prefix, or by asking. See subtypes.ts.
  subtype: "Sous-type",
  // A prompt run at every change of the ticket's status, whoever made it. Text,
  // optional, and empty means nothing happens: see transitions.py.
  on: "On",
  // Why a blocked ticket stopped: a code of blocks.ts, as a select the
  // console filters on. Written when it stops, emptied when it leaves.
  block: "Blocage",
  // The state of the pull request's checks while the ticket is in review: a
  // select with three options (see ci.py), emptied for a repository without CI.
  ci: "CI",
  // Relation to the Agents database: the role a ticket is handled with.
  // Optional, like the goal — and not « Agent », which is the machine's.
  role: "Rôle",
  // Relation to the Objectifs database: what the ticket is for. Named in the
  // singular for the same reason, and only its first page is read.
  goal: "Objectif",
  // Relation to the tickets database itself: the tickets this one comes after.
  // It is not started while one of them is anything but done — see
  // dependencies.py. Optional, like the goal: a board without it runs as before.
  after: "Après",
  // The Schedules database, for what comes back on its own. The first four are
  // what you fill in; the last three are what a pass writes back. A workspace
  // without that database never reads any of them.
  cadence: "Cadence", // select: Hourly, Daily, Weekly, Monthly
  at: "At", // text: "09:00"
  day: "Day", // text: "Monday", or "1".."31"
  active: "Active", // checkbox: unticked stops everything
  next_run: "Next", // date: when the next ticket is born
  last_run: "Last", // date: when the last one was
  last_ticket: "Last ticket", // relation → the tickets database
  // What its tickets say of their Force validated: "forced" or "free", empty to
  // inherit the project's — see recurrence.py. Written on each ticket at birth.
  validation: "Validation", // select: forced, free, or none
  // The workflow it launches instead of making a ticket, by its id; empty for a ticket.
  workflow: "Workflow",
} as const

// The five types of ticket, told apart by the road they take rather than by what
// they are about — see kinds.ts. The keys are what the code says; the values are
// the options of the board's Type column.
export const TYPES = {
  code: "Code",
  writing: "Rédaction",
  external: "Action externe",
  publication: "Publication",
  diagnostic: "Diagnostic",
} as const

// The statuses of the board, and they are meant to be read in that order.
//
// "review" rather than "done": nothing is done when the runner lets go of a
// ticket — a pull request is waiting for a human, and calling that done is how a
// board stops being believed.
//
// One status for a ticket that stopped, "blocked", whether the agent asked a
// question or a session crashed: the board has one column for both, and the
// block cause (`Blocage`, see blocks.ts) is what tells them apart. A `failed`
// status beside it pointed at the same column for as long as there was a board.
//
// "validated" is the answer to the question "review" asks. Reviewing ends in a
// gesture — merge this, publish this — and that gesture is the one thing a
// board cannot do for you and the runner should not decide alone. So you move
// the ticket one column to the right, and the runner does the gesture: it
// merges the pull request, or it publishes what the ticket holds, and only then
// is anything done.
//
// There is no status for "the credit ran out": a ticket nothing was started for
// has not moved, so nothing on the board should say it did. It stays where it
// was and is ticked — see `waiting` in `PROPERTIES`.
//
// "paused" is a ticket you stopped on purpose, with its worktree and its branch
// kept: the runner never takes it back by itself, and only moving it to ready
// runs it again — from the work already there, as any ticket that has run before.
//
// "cancelled" is the other end of a ticket, beside done: given up on, not
// finished. Terminal like it — the runner never runs it, never takes it back —
// and apart from it, because a board that files the tickets nobody wanted any
// more under done is a board whose done stops meaning "this got done".
//
// "draft" is a ticket still being written: the runner never reads nor writes it,
// and never picks it up.
//
// "waiting" is a ticket written and meant to run, whose moment has not come:
// a date not reached yet, or tickets it comes after (« Après ») not finished.
// Nothing is wrong with it — that is "blocked"'s — and nobody has anything to
// do: the runner never picks it up, and moves it to ready by itself once its
// conditions are met (see `Board.release`). It is a column rather than the
// card of a ready ticket saying "not yet", because a ready column full of
// tickets that are not ready was the one place nobody could see what waits,
// and for what.
export const STATUS = {
  waiting: "waiting",
  ready: "ready",
  running: "progress",
  review: "review",
  validated: "validated",
  done: "done",
  blocked: "blocked",
  paused: "paused",
  cancelled: "cancelled",
  draft: "draft",
} as const

export type Property = keyof typeof PROPERTIES

/** The types of ticket, told apart by the road they take: see `kinds.ts`. */
export const KINDS = ["code", "writing", "external", "publication", "diagnostic"] as const
export type Kind = (typeof KINDS)[number]

/**
 * The types `runner.force_validated` may name. A diagnostic is not one of them: it
 * closes by itself once its fix tickets are written, and nothing of it waits for a
 * review.
 */
export const VALIDATED = ["code", "writing", "external", "publication"] as const satisfies Kind[]
export type Validated = (typeof VALIDATED)[number]

/** What a status means to the code, and how the board writes it. */
export type State = keyof typeof STATUS
export type Status = (typeof STATUS)[State]
export const STATUSES = Object.values(STATUS)

/**
 * The other spellings an option is still recognised by: the English words a board
 * was typed with before the names were fixed, and one without its accent.
 */
const KIND_ALIASES: Partial<Record<Kind, readonly string[]>> = {
  writing: ["Writing", "Redaction"],
  external: ["External action"],
}

/**
 * Every spelling a type may carry: the board's, then the older ones. A ticket typed
 * before the names were fixed says “Writing” where the board now says “Rédaction”:
 * read as no type at all, it would be classified again and again.
 */
export function kindNames(kind: Kind): string[] {
  return [TYPES[kind], ...(KIND_ALIASES[kind] ?? [])]
}

/** The type a board option means — or its key, as the database keeps it; "" for one that is none of them. */
export function kindOf(option: unknown): Kind | "" {
  const wanted = casefold(trim(said(option)))
  if (!wanted) return ""
  return KINDS.find((kind) => kind === wanted || kindNames(kind).some((name) => casefold(name) === wanted)) ?? ""
}

/** The state of a pull request's checks, as the board's `CI` column says it. */
export const CI_LABELS = { pending: "en cours", passed: "réussi", failed: "erreur" } as const
