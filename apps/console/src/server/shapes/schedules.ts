import { z } from "zod"

import { Choice } from "./board.ts"
import { StatusCount } from "./statistics.ts"
import { WorkflowRunSummary } from "./workflows.ts"

export const IdeasCalendar = z.object({
  active: z.boolean(),
  next: z.string().describe("The next pass, ISO 8601 to the minute; empty when none is due."),
  last: z.string(),
  upcoming: z.array(z.string()).describe("The passes to come, the next ones first."),
}).describe("The scheduled search for ideas, as the recurrences' calendar draws it: read only.")

export const ScheduleTicketBrief = z.object({
  id: z.string(),
  public_id: z.string(),
  title: z.string(),
  column: z.string(),
  outcome: z.enum(["done", "blocked", "failed", "cancelled", "running"]).describe("How it ended: done, waiting for an answer, stopped on an error, given up — or not yet."),
  created: z.string(),
}).describe("One ticket a schedule made, as its row in the list names it.")

export const Schedule = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  cadence: z.string().describe("\"Hourly\" | \"Daily\" | \"Weekly\" | \"Monthly\", or empty where nobody picked one."),
  at: z.string(),
  day: z.string(),
  active: z.boolean(),
  next: z.string().describe("When the next ticket is due, and when the last one was made. Empty for \"never yet\"."),
  last: z.string(),
  ticket: z.string().describe("The ticket the last occurrence made, addressed as the board addresses one."),
  project: z.string().describe("The project's name, when the server already knew it; the page it points at, always."),
  project_id: z.string(),
  model: z.string(),
  effort: z.string().optional().describe("The effort its tickets are born with, empty for the default; never `max`."),
  priority: z.int().nullable().describe("A score from 0 to 100, null when the schedule says none: its tickets are born at 50."),
  type: z.string().optional().describe("What its tickets are born as, by their keys — `code`, `bug` — empty to let them be guessed."),
  subtype: z.string().optional(),
  on: z.string().optional().describe("The `On` prompt each ticket is born with, empty for none."),
  validation: z.string().optional().describe("Their Force validated: empty inherits the project's, `forced` or `free` decides."),
  goal: z.string().optional().describe("The name of the goal its tickets serve, empty for none."),
  goal_id: z.string().optional(),
  goal_lost: z.boolean().optional().describe("It points at a goal that is deleted or over: its tickets are born without one."),
  problem: z.string().describe("What stops this schedule being acted on, in the words `doctor` prints."),
  review: z.boolean().describe("Written by an MCP client and not yet turned on: the console asks for a read."),
  unreviewed: z.boolean().optional().describe("Its tickets are validated without waiting for anybody: its own Review, or the project's."),
  latest: ScheduleTicketBrief.nullable().optional().describe("The last ticket it made, as the board the console holds says it — absent before one."),
  waiting: ScheduleTicketBrief.nullable().optional().describe("One of its tickets blocked on a question for you — absent when none is."),
  month_cost: z.number().optional().describe("What the tickets it made this month cost, added up."),
  workflow: z.string().optional().describe("The workflow it launches instead of making a ticket; empty, it makes a ticket."),
  workflow_name: z.string().optional(),
  workflow_lost: z.boolean().optional().describe("It points at a workflow that is deleted: it launches nothing."),
  last_run: WorkflowRunSummary.optional().describe("The last execution it launched."),
}).describe("One row of the Schedules database: a recipe for a ticket, and how often it is born.")

export const ScheduleTicket = z.object({
  id: z.string(),
  short: z.string(),
  public_id: z.string().optional(),
  title: z.string(),
  url: z.string(),
  status: z.string(),
  column: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
  created: z.string(),
  cost: z.number().nullable(),
  duration: z.number().nullable().describe("In minutes, as on a card."),
  pull_request: z.string(),
  linked: z.enum(["recorded", "title"]).describe("How it is known to be this schedule's: by its id, or by its title and its date alone — see `web/lineage.py`."),
}).describe("One ticket a schedule made, as its page lists it.")

export const ScheduleRun = z.object({
  at: z.string(),
  outcome: z.enum(["born", "launched", "skipped", "failed"]),
  ticket: z.string().describe("The ticket made, \"\" where none was."),
  title: z.string(),
  reason: z.string().describe("Why no ticket was made, in the runner's words."),
  run: z.string().optional().describe("The execution it launched, for a schedule that launches a workflow."),
  column: z.union([z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]), z.literal("")]).describe("Where that ticket is now, \"\" where there is none or it left the board."),
  inferred: z.boolean().describe("Said from a ticket born before the runner kept its passes, rather than recorded."),
}).describe("One occurrence of a schedule: the ticket it made, or why it made none.")

export const ScheduleTotals = z.object({
  tickets: z.int(),
  cost: z.number(),
  average_cost: z.number().nullable().describe("Over the tickets that have a cost; null when none has."),
  average_duration: z.number().nullable().describe("In minutes, over the tickets that have a duration."),
  success: z.number().nullable().describe("Done over done, failed and cancelled — from 0 to 1, null while none has finished."),
})

export const ScheduleWeek = z.object({
  week: z.string().describe("Its Monday."),
  tickets: z.int(),
  done: z.int(),
  open: z.int(),
  cost: z.number(),
})

export const ScheduleActivity = z.object({
  tickets: z.array(ScheduleTicket).describe("The newest first."),
  runs: z.array(ScheduleRun).describe("The newest first."),
  statuses: z.array(StatusCount),
  totals: ScheduleTotals,
  weeks: z.array(ScheduleWeek),
  since: z.string().describe("When the runner began keeping this schedule's passes; \"\" when it has kept none."),
  matched: z.int().describe("How many tickets were attached by their title alone."),
}).describe("What one schedule made — `web/lineage.py`.")

export const ScheduleChoices = z.object({
  type: z.array(Choice).optional(),
  subtype: z.array(Choice).optional(),
})

export const ScheduleDetail = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  cadence: z.string().describe("\"Hourly\" | \"Daily\" | \"Weekly\" | \"Monthly\", or empty where nobody picked one."),
  at: z.string(),
  day: z.string(),
  active: z.boolean(),
  next: z.string().describe("When the next ticket is due, and when the last one was made. Empty for \"never yet\"."),
  last: z.string(),
  ticket: z.string().describe("The ticket the last occurrence made, addressed as the board addresses one."),
  project: z.string().describe("The project's name, when the server already knew it; the page it points at, always."),
  project_id: z.string(),
  model: z.string(),
  effort: z.string().optional().describe("The effort its tickets are born with, empty for the default; never `max`."),
  priority: z.int().nullable().describe("A score from 0 to 100, null when the schedule says none: its tickets are born at 50."),
  type: z.string().optional().describe("What its tickets are born as, by their keys — `code`, `bug` — empty to let them be guessed."),
  subtype: z.string().optional(),
  on: z.string().optional().describe("The `On` prompt each ticket is born with, empty for none."),
  validation: z.string().optional().describe("Their Force validated: empty inherits the project's, `forced` or `free` decides."),
  goal: z.string().optional().describe("The name of the goal its tickets serve, empty for none."),
  goal_id: z.string().optional(),
  goal_lost: z.boolean().optional().describe("It points at a goal that is deleted or over: its tickets are born without one."),
  problem: z.string().describe("What stops this schedule being acted on, in the words `doctor` prints."),
  review: z.boolean().describe("Written by an MCP client and not yet turned on: the console asks for a read."),
  unreviewed: z.boolean().optional().describe("Its tickets are validated without waiting for anybody: its own Review, or the project's."),
  latest: ScheduleTicketBrief.nullable().optional().describe("The last ticket it made, as the board the console holds says it — absent before one."),
  waiting: ScheduleTicketBrief.nullable().optional().describe("One of its tickets blocked on a question for you — absent when none is."),
  month_cost: z.number().optional().describe("What the tickets it made this month cost, added up."),
  workflow: z.string().optional().describe("The workflow it launches instead of making a ticket; empty, it makes a ticket."),
  workflow_name: z.string().optional(),
  workflow_lost: z.boolean().optional().describe("It points at a workflow that is deleted: it launches nothing."),
  last_run: WorkflowRunSummary.optional().describe("The last execution it launched."),
  body: z.string(),
}).describe("One schedule opened: the row, and its page body — the brief of every ticket it makes.")

export const ScheduleLaunched = z.object({
  ticket: z.string().describe("Empty for a workflow."),
  title: z.string(),
  run: z.string().optional().describe("The execution, for a schedule that launches a workflow."),
}).describe("What a schedule launched by hand made: a ticket, or an execution of its workflow.")

export const ScheduleNamed = z.object({
  id: z.string(),
  name: z.string(),
}).describe("A schedule created, or taken off the board: its row, and what it was called.")

export const ScheduleSaved = z.object({
  id: z.string(),
})

export const Schedules = z.object({
  enabled: z.boolean().describe("`runner.schedule`: off, and nothing is born however the rows are ticked."),
  database: z.boolean().describe("Whether the workspace has a Schedules database at all."),
  timezone: z.string().optional().describe("The zone the hours are said in (the runner's), for the calendar to lay them out in; empty when unknown."),
  schedules: z.array(Schedule),
  choices: ScheduleChoices.optional().describe("What the form offers for the type and the sub-type: only the columns the database has."),
  ideas_pass: IdeasCalendar,
})
