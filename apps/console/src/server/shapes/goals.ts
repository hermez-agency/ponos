import { z } from "zod"

export const GoalTicket = z.object({
  id: z.string(),
  short: z.string(),
  public_id: z.string().optional(),
  title: z.string(),
  column: z.string().describe("The key of the board's column it stands in, as `Goal.tickets` counts it."),
})

export const GoalSchedule = z.object({
  id: z.string(),
  name: z.string(),
  active: z.boolean(),
})

export const Goal = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  description: z.string().describe("The row's own columns, as written on the board — empty where it has none."),
  criterion: z.string(),
  due: z.string(),
  status: z.string(),
  active: z.boolean().describe("Whether its status says it is still worked toward (`goals.ACTIVE`, or none): only those are offered to a ticket that does not already serve it."),
  priority: z.int().nullable().describe("A score from 0 to 100, a select's word read as its score — none where the cell is empty."),
  projects: z.array(z.string()).describe("The names of the projects it is for."),
  project_ids: z.array(z.string()).optional().describe("Those projects' page ids, as the form sends them back."),
  tickets: z.record(z.string(), z.int()).describe("How many of the tickets pointing at it are in each column, by the column's key — counted from the board, not read off a rollup. A column with none is not a key."),
  linked: z.array(GoalTicket).optional().describe("The tickets pointing at it, as the form lists them and its page draws them."),
  recurrences: z.array(GoalSchedule).optional().describe("The schedules whose tickets serve it, as its page lists them."),
}).describe("One row of the goals database, and how far its tickets have gone.")

export const GoalTicketFailed = z.object({
  id: z.string(),
  error: z.string().describe("Why the board refused to point that ticket at the goal, or to release it."),
})

export const GoalCreated = z.object({
  id: z.string(),
  written: z.array(z.string()).describe("The tickets pointed at the goal, or released from it, by this save — none when the form did not send its tickets."),
  failed: z.array(GoalTicketFailed).describe("Those the board refused, each with why: the others were written all the same."),
  name: z.string(),
})

export const GoalNamed = z.object({
  id: z.string(),
  name: z.string(),
})

export const GoalSaved = z.object({
  id: z.string(),
  written: z.array(z.string()).describe("The tickets pointed at the goal, or released from it, by this save — none when the form did not send its tickets."),
  failed: z.array(GoalTicketFailed).describe("Those the board refused, each with why: the others were written all the same."),
})

export const Goals = z.object({
  goals: z.array(Goal),
  statuses: z.array(z.string()).describe("The options of the goals' status column, in the database's order."),
  configured: z.boolean().describe("Whether the workspace has a goals database at all."),
})

export const TicketGoal = z.object({
  id: z.string(),
  goal_id: z.string().describe("Empty when the ticket now serves none."),
})

export const TicketProject = z.object({
  id: z.string(),
  project: z.string().describe("The project's id, whatever the request named it by."),
  project_name: z.string(),
  status: z.string().describe("The ticket's column afterwards: ready when it was asked to run again."),
})
