import { z } from "zod"

export const Edited = z.object({
  name: z.string(),
  avatar: z.string(),
  at: z.string(),
})

export const IdeaAuthor = z.object({
  kind: z.enum(["ponos", "human"]),
  name: z.string().describe("Empty when the console could not tell who it was talking to."),
  avatar: z.string(),
}).describe("Who wrote an idea, or last changed it: Ponos, or a person by the name and picture they had then.")

export const Idea = z.object({
  id: z.int(),
  scope: z.enum(["global", "project"]),
  project: z.string().describe("The project it was proposed for; empty for the workspace's."),
  kind: z.enum(["ticket", "project"]),
  category: z.enum(["", "ux", "feature", "security", "technical"]).describe("What the idea is about — exactly one of them, or \"\" for one nobody sorted."),
  score: z.int().nullable().describe("Relevance out of 100; null for an idea not scored (yet)."),
  score_reason: z.string().describe("The line that says why it has that score."),
  score_error: z.string().describe("Why the last attempt to score it gave nothing; empty when none failed."),
  scoring: z.boolean().describe("Whether the light model is scoring it now: the pill says \"…\"."),
  title: z.string(),
  description: z.string(),
  where: z.string(),
  done: z.array(z.string()),
  out: z.array(z.string()),
  status: z.enum(["proposed", "kept", "discarded", "ticket"]),
  ticket: z.string().describe("The draft it became once kept."),
  created: z.string().describe("The project it created when it was the idea of one."),
  decided_at: z.string().nullable(),
  created_at: z.string(),
  changed_at: z.string().describe("When its status last changed, whichever way."),
  origin: z.enum(["ponos", "manual"]),
  author: IdeaAuthor,
  edited: Edited.nullable().describe("The last person who reworded it; null when nobody has."),
}).describe("One idea, Ponos's or written by hand, as `/api/ideas` says it.")

export const Found = z.object({
  ideas: z.array(Idea),
  error: z.string(),
}).describe("What asking for a batch brought back.")

export const StatusCounts = z.object({
  proposed: z.int(),
  kept: z.int(),
  discarded: z.int(),
  ticket: z.int(),
})

export const IdeaList = z.object({
  scope: z.enum(["global", "project", "all"]),
  project: z.string(),
  ideas: z.array(Idea),
  counts: StatusCounts,
}).describe("Every idea of one scope, and how many are in each status.")

export const Ideas = z.object({
  scope: z.enum(["global", "project"]),
  project: z.string(),
  ideas: z.array(Idea),
  decided: z.array(Idea),
  undo: Idea.nullable(),
}).describe("The ideas of one scope: the pile, the last decisions, and whether one can be taken back.")

export const IdeasSkipped = z.object({
  name: z.string(),
  reason: z.string(),
})

export const IdeasLastPass = z.object({
  at: z.string(),
  found: z.int(),
  cost_usd: z.number(),
  projects: z.int(),
  skipped: z.array(IdeasSkipped),
  error: z.string(),
})

export const IdeasSettings = z.object({
  schedule: z.string(),
  at: z.string(),
  day: z.string(),
  every_hours: z.int(),
  cron: z.string(),
  scope: z.string(),
  workspace: z.boolean(),
  per_batch: z.int(),
  skip_above: z.int(),
  budget_usd: z.number(),
  notify: z.boolean(),
  model: z.string(),
}).describe("The keys of `[runner]` that say how ideas are found on their own, as the dialog has them.")

export const IdeasProject = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  own: z.boolean().nullable().describe("The project's own word, None when the file speaks for it."),
}).describe("A project in the dialog's list, and whether a pass covers it.")

export const IdeasPlan = z.object({
  settings: IdeasSettings,
  projects: z.array(IdeasProject),
  problem: z.string().describe("Why the schedule cannot fire; empty when it can, or is off."),
  next: z.string(),
  last: IdeasLastPass.nullable(),
  running: z.boolean(),
  timezone: z.string(),
  saved: z.array(z.string()).optional().describe("The keys a save wrote, in the answer to one."),
}).describe("When ideas are found on their own, for which projects, and how the last pass went.")

export const Undone = z.object({
  idea: Idea,
  was: z.enum(["proposed", "kept", "discarded", "ticket"]),
}).describe("The last decision taken back: the idea proposed again, and what it had been.")

export const Unscored = z.object({
  count: z.int(),
  calls: z.int().describe("One call a scope and twenty ideas, each of them capped."),
  ceiling_usd: z.number(),
  model: z.string(),
  running: z.boolean().describe("Whether a pass is scoring them now."),
}).describe("The ideas with no score, and what scoring them may cost at most.")
