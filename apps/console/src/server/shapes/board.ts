import { z } from "zod"

import { Picture } from "./projects.ts"
import { TicketWorkflowRun } from "./workflows.ts"

export const Awaited = z.object({
  id: z.string(),
  public_id: z.string().describe("`PON-36`, empty for a ticket numbered by nobody."),
  title: z.string(),
  column: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
}).describe("A ticket another one comes after (« Après »), and where it stands — see `dependencies.py`.")

export const Words = z.object({
  en: z.string(),
  fr: z.string(),
})

export const Block = z.object({
  code: z.string(),
  family: z.enum(["merge", "session", "infrastructure", "question", "access"]).describe("The family the cause belongs to, drawn with its icon."),
  who: z.enum(["ponos", "user", "external"]).describe("Who has to move: Ponos, you, or something outside both."),
  action: z.enum(["retry", "answer", "clean", "base-ci", "open-pr"]).describe("What a stopped card offers: run it again, answer, clean, the base's CI, the pull request."),
  policy: z.string().describe("What the runner may do on its own: `retry:n`, `wait-base`, `wait-billing` or `ask`."),
  fix: z.boolean().describe("Whether « Rebase, resolve and fix » is offered for it — see `blocks.FIXABLE`."),
  label: Words,
  help: Words,
}).describe("Why a ticket stopped, as `blocks.py` describes it — its words in both languages.")

export const Held = z.object({
  reason: z.string(),
  detail: z.string(),
})

export const Check = z.object({
  name: z.string(),
  bucket: z.string(),
  link: z.string(),
})

export const Ci = z.object({
  state: z.enum(["pending", "passed", "failed"]),
  label: z.string().describe("The board's word for it (« en cours », « réussi », « erreur »)."),
  checks: z.array(Check).describe("`gh pr checks` buckets: pass, fail, pending, skipping, cancel."),
  link: z.string().describe("GitHub's page listing the checks."),
  retries: z.int().describe("How many times Ponos put the ticket back in ready for this CI or a conflict."),
  limit: z.int().describe("`review.ci_retries`: how many it may."),
}).describe("A pull request's checks as the runner last read them: stored, never fetched with the board.")

export const Phase = z.object({
  key: z.enum(["starting", "session", "rebase", "review", "local-ci", "checks", "repair", "resolve"]),
  detail: z.string().describe("The base for a rebase or a resolution, the model of a self-review, the command for the local CI, the pull request for its checks or their repair."),
  since: z.string().describe("When it began, ISO 8601 in UTC."),
}).describe("What a ticket in progress is going through, as the runner last wrote it — see `state.enter`.")

export const WorkTime = z.object({
  work: z.number().describe("Seconds of work, as of the moment the ticket was read."),
  paused: z.number().describe("Seconds waited on a question, a block or credit."),
  sessions: z.int(),
  running: z.boolean().describe("Whether a session is working on it now: the clock goes."),
  pause: z.enum(["", "question", "blocked", "credit"]).describe("Why the clock is stopped, if it is: `question`, `blocked` or `credit`."),
}).describe("`worktime` on a ticket: how long Ponos worked on it — see `worktime.py`.")

export const Estimate = z.object({
  cost: z.number().describe("The median cost, in dollars."),
  cost_high: z.number().describe("The 80th centile of the cost: one ticket in five went past it."),
  seconds: z.number().describe("The median duration."),
  seconds_high: z.number().describe("The 80th centile of the duration."),
  tickets: z.int().describe("How many tickets it stands on: never fewer than `estimates.LEAST`."),
  basis: z.enum(["subtype", "project", "type"]).describe("What they share with this one: project, type, sub-type and model; project and type; the type alone."),
}).describe("What a ticket is likely to cost and take, from the tickets like it that ran — see `estimates.py`.")

export const Ticket = z.object({
  id: z.string(),
  short: z.string(),
  public_id: z.string().describe("The id said out loud, `PON-142` — empty for a ticket numbered by nobody."),
  title: z.string(),
  url: z.string(),
  status: z.string(),
  column: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
  project: z.string(),
  project_id: z.string().optional().describe("The project's page id, empty for a ticket without one."),
  project_icon: Picture.optional().describe("The project's icon, as `Project.icon` is: emoji, image or empty."),
  goal: z.string().optional().describe("The name of the goal it serves, empty for a ticket that serves none — see `goals.py`."),
  goal_id: z.string().optional().describe("That goal's page id, empty with it."),
  kind: z.string().describe("The project's kind of work, `code` or `document`."),
  type: z.string().describe("The ticket's own type, as the board spells it: Code, Writing, External action…"),
  priority: z.int().nullable().describe("A score from 0 to 100, an empty cell read as 50; null on a board without the column."),
  model: z.string(),
  model_label: z.string().optional().describe("`model` as `provider/model` — claude/haiku, deepseek/r1 — said by `models.label`."),
  effort: z.string().optional().describe("How hard its next session thinks — `low` to `max` — empty for Claude Code's default."),
  progress: z.string(),
  runner: z.string(),
  pull_request: z.string(),
  session: z.string(),
  session_link: z.string(),
  cost: z.number().nullable(),
  duration: z.number().nullable(),
  scheduled: z.string(),
  after: z.array(Awaited).optional().describe("The tickets it waits for, in their order, each with its column: finished when done or validated. A ticket named that is not there any more is left out."),
  created: z.string(),
  edited: z.string().describe("The page's `last_edited_time`: when a done ticket closed, where the runner's history does not say."),
  sync: z.enum(["pending", "failed", "conflict"]).optional().describe("A move that has not reached the board: on its way, refused, or not made because the ticket had been changed meanwhile — see `web/board.py`."),
  sync_error: z.string().optional().describe("Why, when it is not on its way."),
  sync_status: z.string().optional().describe("The status the move was to."),
  held: Held.optional().describe("On a ready card only: why it is still there — see `held` in `web/board.py`."),
  block: Block.nullable().optional().describe("On a blocked or failed card only: why it stopped — see `blocks.py`."),
  ci: Ci.nullable().optional().describe("In review with a pull request that has checks only: where they stand — see `ci.py`."),
  phase: Phase.nullable().optional().describe("In progress only: what it is going through now, and since when — null when the runner wrote nothing about it."),
  subtype: z.string().optional().describe("A code ticket's sub-type, by its key — `bug`, `docs` — or empty: see `subtypes.py`."),
  worktime: WorkTime.nullable().optional().describe("How long Ponos worked on it, the clock stopped while it waited — null when no run was made: see `worktime.py`."),
  estimate: Estimate.nullable().optional().describe("On a ready or draft ticket only: what it is likely to cost and take — null without enough history."),
  excerpt: z.string().optional().describe("The first lines of its result, in plain words — empty before one: see results.py."),
})

export const Column = z.object({
  key: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
  name: z.string(),
})

export const Choice = z.object({
  value: z.string(),
  label: z.string(),
})

export const GoalChoice = z.object({
  value: z.string(),
  label: z.string(),
  projects: z.array(z.string()).describe("The page ids of the projects the goal is for: the form puts the chosen project's first."),
})

export const TicketChoices = z.object({
  type: z.array(Choice).optional(),
  model: z.array(Choice).optional(),
  effort: z.array(Choice).optional(),
  subtype: z.array(Choice).optional(),
  goal: z.array(GoalChoice).optional().describe("The goals a new ticket may serve: only on a board with the column, and goals still worked toward to point at."),
})

export const Subtype = z.object({
  key: z.string(),
  option: z.string().describe("How the board writes it: « Amélioration », « Sécurité »."),
  label: z.string().describe("The developers' word — « Feature », « Security » — shown as it is in every language: a sub-type is never translated, see `SUBTYPES` in subtypes.py."),
  commit: z.string().describe("The prefix of its commits: `fix`, `feat`…"),
  changelog: z.string().describe("Its CHANGELOG section, empty for none."),
}).describe("One sub-type of a code ticket, whole, as the board sends the table of them.")

export const Board = z.object({
  tickets: z.array(Ticket),
  validate: z.boolean().optional().describe("Whether this board has a `validated` column the runner would honour."),
  cancel: z.boolean().optional().describe("Whether this board has a `cancelled` column to give a ticket up in."),
  columns: z.array(Column),
  choices: TicketChoices.optional().describe("What a new ticket may be given beside its title, for the columns this board has: a column it lacks is not a key here."),
  priority: z.boolean().optional().describe("Whether this board has a priority column to write a score in."),
  plan: z.boolean().optional().describe("Whether this board has a « Plan d'abord » checkbox to tick on a new ticket."),
  subtypes: z.array(Subtype).optional().describe("The sub-types of a code ticket, in the order they are offered."),
  model: z.string().optional().describe("What a ticket with no model of its own runs on: `runner.model`, empty for Claude Code's own."),
  places: z.int().optional().describe("How many tickets the runner takes at once: `runner.max_concurrent`, what the column of work in flight is counted against."),
  version: z.int().optional().describe("Which board the stream sent, for the changes that follow it."),
  hidden: z.record(z.string(), z.int()).optional().describe("How many tickets of each closed column `GET /api/board` left out — only its latest are answered; `?closed=all` answers them all."),
})

export const Changed = z.object({
  after: z.string(),
  ticket: Ticket,
})

export const BoardChanges = z.object({
  base: z.int(),
  version: z.int(),
  changed: z.array(Changed).describe("Changed or new, each with the ticket it now follows (`\"\"`: the first)."),
  removed: z.array(z.string()),
}).describe("What moved on the board since version `base`, as the stream sends it.")

export const Earlier = z.object({
  said: z.string(),
  at: z.string().describe("When that pass ended, as the journal has it — empty when it has no run."),
}).describe("What the last pass wrote on a card that has left the column it was written for.")

export const Estimated = z.object({
  estimate: Estimate.nullable().describe("Null without enough tickets to compare with."),
})

export const ModelInUse = z.object({
  label: z.string(),
  full: z.string(),
  default: z.boolean(),
  ran: z.boolean().describe("Whether a session has run on it; false while it is only the one a first session would take."),
})

export const Moved = z.object({
  id: z.string(),
  status: z.string().describe("The status as the board spells it."),
  sync: z.literal("pending").optional().describe("On its way to the board, and not there yet: see `web/board.py`."),
}).describe("A move queued for the board: the status it goes to.")

export const Origin = z.object({
  id: z.string(),
  name: z.string(),
  exists: z.boolean().describe("False once the schedule was deleted: its name is then all that is left."),
}).describe("The schedule that made a ticket — see `lineage.origin`.")

export const PreviewShot = z.object({
  side: z.enum(["before", "after"]),
  page: z.string(),
  file: z.string().describe("Its name, served by `GET /api/tickets/<id>/previews/<file>`."),
}).describe("One capture kept for a ticket: which side of the change, which page, which file.")

export const ResultVersion = z.object({
  version: z.int(),
  text: z.string(),
  source: z.string().describe("Who wrote it: `session`, `edit` (a hand in the console), `migration`."),
  author: z.string().describe("The account that retouched it, empty for a session."),
  at: z.string(),
}).describe("One version of a ticket's result — see results.py.")

export const TicketAfter = z.object({
  id: z.string(),
  after: z.array(z.string()).describe("The ids of the tickets it now waits for; empty for none."),
  named: z.array(z.string()).describe("The same, said out loud: `PON-36`, or the title of a ticket numbered by nobody."),
})

export const TicketCreated = z.object({
  id: z.string(),
  title: z.string(),
}).describe("A ticket written on the board: its page, and the title it was given.")

export const TicketDetail = z.object({
  id: z.string(),
  short: z.string(),
  public_id: z.string().describe("The id said out loud, `PON-142` — empty for a ticket numbered by nobody."),
  title: z.string(),
  url: z.string(),
  status: z.string(),
  column: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
  project: z.string(),
  project_id: z.string().optional().describe("The project's page id, empty for a ticket without one."),
  project_icon: Picture.optional().describe("The project's icon, as `Project.icon` is: emoji, image or empty."),
  goal: z.string().optional().describe("The name of the goal it serves, empty for a ticket that serves none — see `goals.py`."),
  goal_id: z.string().optional().describe("That goal's page id, empty with it."),
  kind: z.string().describe("The project's kind of work, `code` or `document`."),
  type: z.string().describe("The ticket's own type, as the board spells it: Code, Writing, External action…"),
  priority: z.int().nullable().describe("A score from 0 to 100, an empty cell read as 50; null on a board without the column."),
  model: z.string(),
  model_label: z.string().optional().describe("`model` as `provider/model` — claude/haiku, deepseek/r1 — said by `models.label`."),
  effort: z.string().optional().describe("How hard its next session thinks — `low` to `max` — empty for Claude Code's default."),
  progress: z.string(),
  runner: z.string(),
  pull_request: z.string(),
  session: z.string(),
  session_link: z.string(),
  cost: z.number().nullable(),
  duration: z.number().nullable(),
  scheduled: z.string(),
  after: z.array(Awaited).optional().describe("The tickets it waits for, in their order, each with its column: finished when done or validated. A ticket named that is not there any more is left out."),
  created: z.string(),
  edited: z.string().describe("The page's `last_edited_time`: when a done ticket closed, where the runner's history does not say."),
  sync: z.enum(["pending", "failed", "conflict"]).optional().describe("A move that has not reached the board: on its way, refused, or not made because the ticket had been changed meanwhile — see `web/board.py`."),
  sync_error: z.string().optional().describe("Why, when it is not on its way."),
  sync_status: z.string().optional().describe("The status the move was to."),
  held: Held.optional().describe("On a ready card only: why it is still there — see `held` in `web/board.py`."),
  block: Block.nullable().optional().describe("On a blocked or failed card only: why it stopped — see `blocks.py`."),
  ci: Ci.nullable().optional().describe("In review with a pull request that has checks only: where they stand — see `ci.py`."),
  phase: Phase.nullable().optional().describe("In progress only: what it is going through now, and since when — null when the runner wrote nothing about it."),
  subtype: z.string().optional().describe("A code ticket's sub-type, by its key — `bug`, `docs` — or empty: see `subtypes.py`."),
  worktime: WorkTime.nullable().optional().describe("How long Ponos worked on it, the clock stopped while it waited — null when no run was made: see `worktime.py`."),
  estimate: Estimate.nullable().optional().describe("On a ready or draft ticket only: what it is likely to cost and take — null without enough history."),
  excerpt: z.string().optional().describe("The first lines of its result, in plain words — empty before one: see results.py."),
  content: z.string().describe("The page's blocks, flattened the way the runner reads them."),
  mission: z.string().describe("The page's first part, the one a session is told — see ticket_page.py."),
  result: z.string().describe("What the ticket delivers — the post, the report, the summary of a change: its last version, empty before a session rendered one. See results.py."),
  results: z.array(ResultVersion).describe("Every version of the result, the newest first."),
  journal: z.string().describe("« What was done »: the last session's report, then the history — empty before any session."),
  branch: z.string().optional().describe("The branch its work was left on, found by the ticket's short id; left out for a ticket that never ran, or whose clone is not on this disk."),
  model_in_use: ModelInUse.optional().describe("The model it runs on: the last session's own word, then the column, then the defaults."),
  schedule: Origin.optional().describe("The schedule it was born of, left out for a ticket no schedule made."),
  workflow_runs: z.array(TicketWorkflowRun).optional().describe("The executions launched from it, the latest first — left out when there is none."),
  on: z.string().optional().describe("The prompt run at every change of the ticket's status, empty for none."),
  validation: z.string().optional().describe("Its own Force validated: empty to inherit the project's or the global one, `forced`, or `free` (waits for the review whatever they say)."),
  validation_inherited: z.string().optional().describe("What it inherits: `project` or `global` when that validates it without a review, empty when it waits for one."),
  previews: z.array(PreviewShot).optional().describe("The before/after captures of its pages, empty when none were taken."),
  earlier: Earlier.optional().describe("On a ready or draft ticket only: the line its card no longer draws — see `_notes`."),
}).describe("A ticket, with the page under it: the brief, the report, the notes between.")

export const TicketEffort = z.object({
  id: z.string(),
  effort: z.string().describe("Empty when Claude Code's default is what it runs at."),
})

export const TicketModel = z.object({
  id: z.string(),
  model: z.string().describe("Empty when the runner's model is the one it runs on."),
  model_label: z.string(),
})

export const TicketOn = z.object({
  id: z.string(),
  on: z.string().describe("The prompt now run at every change of status, empty once removed."),
})

export const TicketPriority = z.object({
  id: z.string(),
  priority: z.int().describe("The score it now has, from 0 to 100."),
})

export const TicketResult = z.object({
  id: z.string(),
  result: z.string().describe("The result as it now stands: its last version."),
  results: z.array(ResultVersion).describe("Every version, the newest first."),
})

export const TicketScheduled = z.object({
  id: z.string(),
  scheduled: z.string().describe("The moment it is held back until, ISO 8601 with its offset; empty for « now »."),
})

export const TicketValidation = z.object({
  id: z.string(),
  validation: z.string().describe("The ticket's own Force validated: \"\" to inherit, \"forced\" or \"free\"."),
})

export const Transition = z.object({
  id: z.int(),
  old: z.string(),
  new: z.string(),
  depth: z.int().describe("How many generations of tickets created by an execution it is below a person's."),
  state: z.string().describe("`pending`, `running`, `ok`, `failed` or `skipped`."),
  seen_at: z.string(),
  started_at: z.string(),
  ended_at: z.string(),
  cost_usd: z.number().nullable(),
  seconds: z.number().nullable(),
  session: z.string(),
  result: z.string().describe("What the session said, or why it did not run."),
}).describe("One change of status met on a ticket that carries an « On » prompt, and what running it did.")

export const Transitions = z.object({
  transitions: z.array(Transition),
})
