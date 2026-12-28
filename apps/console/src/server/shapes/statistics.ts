import { z } from "zod"

import { Words } from "./board.ts"

export const BlockCount = z.object({
  code: z.string(),
  family: z.enum(["merge", "session", "infrastructure", "question", "access"]).describe("The family the cause belongs to, drawn with its icon."),
  who: z.enum(["ponos", "user", "external"]).describe("Who has to move: Ponos, you, or something outside both."),
  action: z.enum(["retry", "answer", "clean", "base-ci", "open-pr"]).describe("What a stopped card offers: run it again, answer, clean, the base's CI, the pull request."),
  policy: z.string().describe("What the runner may do on its own: `retry:n`, `wait-base`, `wait-billing` or `ask`."),
  fix: z.boolean().describe("Whether « Rebase, resolve and fix » is offered for it — see `blocks.FIXABLE`."),
  label: Words,
  help: Words,
  count: z.int(),
})

export const Week = z.object({
  week: z.string(),
  counts: z.record(z.string(), z.int()),
})

export const Blocks = z.object({
  total: z.int(),
  weeks: z.array(Week),
  causes: z.array(BlockCount),
})

export const Dated = z.object({
  history: z.int(),
  edited: z.int(),
})

export const MadeBucket = z.object({
  kind: z.string(),
  subtype: z.string(),
  project: z.string(),
  count: z.int(),
  bucket: z.string(),
})

export const MadeCell = z.object({
  kind: z.string(),
  subtype: z.string(),
  project: z.string(),
  count: z.int(),
}).describe("One count of tickets created: a type and a sub-type key, \"\" for none of them.")

export const Made = z.object({
  unit: z.enum(["day", "week"]),
  buckets: z.array(z.string()),
  cells: z.array(MadeBucket),
  before: z.array(MadeCell),
}).describe("The tickets created, as cells: by day or by week (named by its Monday), and for the period before.")

export const ProjectCount = z.object({
  name: z.string(),
  count: z.int(),
})

export const Totals = z.object({
  open: z.int(),
  closed: z.int(),
  created: z.int(),
  cost: z.number(),
})

export const StatisticsDay = z.object({
  day: z.string(),
  created: z.int(),
  closed: z.int(),
  open: z.int(),
  cost: z.number(),
}).describe("One day of the statistics page. `open` is what was still open that evening, `cost` what was spent since the period began.")

export const StatusCount = z.object({
  key: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
  count: z.int(),
})

export const SubtypeCount = z.object({
  key: z.string(),
  option: z.string().describe("How the board writes it: « Amélioration », « Sécurité »."),
  label: z.string().describe("The developers' word — « Feature », « Security » — shown as it is in every language: a sub-type is never translated, see `SUBTYPES` in subtypes.py."),
  commit: z.string().describe("The prefix of its commits: `fix`, `feat`…"),
  changelog: z.string().describe("Its CHANGELOG section, empty for none."),
  count: z.int(),
  cost: z.number().nullable(),
  duration: z.number().nullable(),
})

export const Subtypes = z.object({
  total: z.int(),
  weeks: z.array(Week),
  subtypes: z.array(SubtypeCount),
})

export const VersionCount = z.object({
  version: z.string().describe("« Opus 5.6 » — see `models.version_label`; \"\" when no model was recorded."),
  runs: z.int(),
  cost: z.number().nullable().describe("The median cost of one run; null when none reported one."),
  duration: z.number().nullable().describe("The median duration of one run, in minutes."),
  tickets: z.int(),
  retaken: z.int().describe("Of those tickets, the ones where a run of this version was followed by another."),
  blocked: z.int().describe("Of those tickets, the ones where a run of this version ended blocked or failed."),
})

export const Statistics = z.object({
  from: z.string(),
  to: z.string(),
  totals: Totals,
  days: z.array(StatisticsDay),
  statuses: z.array(StatusCount).describe("The tickets created in the period, by the column they are in now."),
  projects: z.array(ProjectCount).describe("The same tickets, by project; \"\" for a ticket with none."),
  dated: Dated.describe("How many closings the runner's history dated, and how many the page's last edit had to."),
  average: z.number().nullable().describe("What a ticket closed in the period cost in all; null when none was."),
  blocks: Blocks.optional().describe("The stops of the period: by week (named by its Monday), and by cause, the commonest first."),
  subtypes: Subtypes.optional().describe("The code tickets closed in the period: by week and by sub-type, with what one of each took."),
  versions: z.array(VersionCount).optional().describe("The runs ended in the period, by model version, the most used first."),
  made: Made.optional().describe("The tickets created in the period, by bucket, type, sub-type and project — see `lib/made.ts`."),
}).describe("The statistics of one period — `web/statistics.py`.")
