import { z } from "zod"

import { Words } from "./board.ts"
import { ChatDefaults } from "./conversation.ts"

export const ActivityEvent = z.object({
  id: z.string(),
  at: z.string(),
  type: z.string(),
  ticket: z.string(),
  public_id: z.string(),
  title: z.string(),
  project: z.string(),
  actor: z.string(),
  detail: z.record(z.string(), z.unknown()),
}).describe("One thing that happened, as the journal of activities tells it. `type` says what; `actor` who (\"runner\" for Ponos itself, a name for a person, \"\" when nobody is named); `detail` the few facts the sentence is made of — a status's `from` and `to`, a session's `seconds`, `cost` and `reason`, a pull request's `url`, a vault entry's `name`. Never a value of the vault. `ticket` is the ticket's id, `public_id` the one said out loud.")

export const Activity = z.object({
  events: z.array(ActivityEvent),
  total: z.int(),
  page: z.int(),
  per_page: z.int(),
}).describe("One page of the journal of activities, the most recent first.")

export const DesktopBlocked = z.object({
  id: z.string(),
  public_id: z.string(),
  title: z.string(),
  why: Words.describe("The block's label — empty words when the runner wrote no cause."),
}).describe("A blocked ticket, as the desktop app's menu lists it.")

export const Desktop = z.object({
  state: z.enum(["stopped", "blocked", "working", "idle"]).describe("The most pressing first: the daemon not running, a ticket blocked, one in progress."),
  daemon: z.string().describe("`running`, or why it is not — `RunnerState.daemon`'s word."),
  running: z.int().describe("How many tickets are in progress."),
  blocked: z.array(DesktopBlocked),
}).describe("What the desktop app's icon says — see `web/desktop.py`.")

export const Forked = z.object({
  ticket: z.string(),
  run: z.int(),
  position: z.int(),
  status: z.string().describe("The status the ticket goes to, as the board spells it."),
}).describe("A new session asked for, from one step of a run: the ticket goes back to ready.")

export const RunnerPause = z.object({
  since: z.string().describe("When it was paused, ISO 8601 with its offset."),
  by: z.string().describe("Who paused it: an account's name, `terminal`, an MCP client — or \"\"."),
  until: z.string().describe("When it resumes on its own, ISO 8601 with its offset; \"\" for a resume by hand."),
  mode: z.string().describe("`drain`: the sessions in flight go on to their end; `now`: they were paused too."),
  stopped: z.array(z.string()).describe("The tickets the pause stopped in flight, put back in Ready by the resume."),
}).describe("Ponos paused as a whole — see pause.py.")

export const Halt = z.object({
  pause: RunnerPause.nullable(),
  ready: z.int(),
}).describe("Whether Ponos is paused, and how many ready tickets wait for it.")

export const History = z.object({
  entries: z.array(z.record(z.string(), z.unknown())),
}).describe("The last lines of `ponos history`, newest first. Each is the entry a pass recorded — a run, a merge, a ticket a schedule made — and its keys are its kind's: `at`, `id` and `status` on every one.")

export const Launched = z.object({
  status: z.string(),
  message: z.string(),
}).describe("What « Run now » came to: `started`, `full` (no place free) or `refused`.")

export const LogEntry = z.object({
  name: z.string(),
  ticket: z.string(),
  at: z.number(),
  size: z.int(),
}).describe("One session log on disk, as `/api/logs` lists it.")

export const Step = z.object({
  label: z.string(),
  detail: z.string(),
  said: z.boolean().optional(),
  position: z.int().optional().describe("Where the step stands in its run, and when — only on a step read from the journal."),
  at: z.string().optional(),
  forkable: z.boolean().optional().describe("Whether a new session can start from this step — see `forks.py`."),
}).describe("A line of a session: the tool it used, and what it used it on — or, `said`, what the agent wrote.")

export const LogSteps = z.object({
  name: z.string(),
  count: z.int(),
  steps: z.array(Step),
}).describe("One session log, read as steps.")

export const Logs = z.object({
  logs: z.array(LogEntry),
})

export const Place = z.object({
  ticket: z.string(),
  title: z.string(),
  project: z.string(),
  kind: z.string().describe("`ticket`, `publication`, `replies` or `session` — a session nobody carries on."),
  since: z.number(),
}).describe("One of the daemon's places, and what holds it.")

export const ProjectPlaces = z.object({
  name: z.string(),
  busy: z.int(),
  limit: z.int(),
})

export const Waiting = z.object({
  ticket: z.string(),
  title: z.string(),
  project: z.string(),
  why: z.string().describe("`places`, `project`, `after`, `date`, `credits`, `reserve` or `paused`."),
  detail: z.string(),
}).describe("A ticket of the queue, and why it waits.")

export const Places = z.object({
  width: z.int(),
  per_project: z.int(),
  free: z.int(),
  busy: z.array(Place),
  projects: z.array(ProjectPlaces),
  queue: z.array(Waiting),
}).describe("The daemon's places — taken, free, per project — and its queue.")

export const Run = z.object({
  id: z.int(),
  ticket: z.string(),
  title: z.string(),
  kind: z.string(),
  project: z.string(),
  agent: z.string(),
  session: z.string(),
  log: z.string(),
  started_at: z.string(),
  ended_at: z.string().nullable().describe("Null while the run is going on — or when it was killed before it could say."),
  status: z.string().nullable().describe("`done`, `blocked`, `failed`, `waiting` or `validated`."),
  reason: z.string(),
  cost_usd: z.number().nullable(),
  steps: z.int(),
  model: z.string().optional().describe("What the run was asked to run on, and what its session said it ran on."),
  effort: z.string().optional().describe("The `--effort` its session was started with, empty when none was."),
  reported: z.string().optional(),
  model_label: z.string().optional().describe("Whichever of the two is known, with its version — « Opus 5.6 » — or as `provider/model` when it names none."),
  parent: z.int().nullable().optional().describe("The run this one started again from, at its step `parent_position` — see `forks.py`."),
  parent_position: z.int().nullable().optional(),
}).describe("One run of a ticket, as the local journal keeps it — see `journal.py`.")

export const RunSteps = z.object({
  run: z.int(),
  count: z.int(),
  steps: z.array(Step),
  more: z.boolean(),
  ended: z.boolean(),
}).describe("A page of a run's steps. `more`: there are older ones than the first here.")

export const Running = z.object({
  source: z.string(),
  log: z.string(),
}).describe("A session in flight: the ticket it belongs to (its short id), and its log.")

export const RunningCommit = z.object({
  commit: z.string(),
  date: z.string(),
  subject: z.string(),
}).describe("The commit the console runs: its full hash, its date, its subject.")

export const Upgrade = z.object({
  phase: z.enum(["idle", "waiting", "downloading", "installing", "restarting", "done", "failed"]),
  detail: z.string().describe("What it waits for while `waiting`; the version being installed while `installing`."),
  error: z.string(),
  target: z.string().describe("The version being installed, or the one the console came back on."),
  log: z.array(z.string()),
  log_path: z.string(),
  available: z.boolean(),
  current: z.string().describe("The installed commit and the newest one, both short."),
  latest: z.string(),
  tag: z.string().describe("The release the newest one is, on the release channel."),
  behind: z.int().describe("How many commits behind the newest one, and their subjects, newest first."),
  commits: z.array(z.string()),
  notes: z.string().describe("The release notes, or the commits in between."),
  automatic: z.boolean().describe("Whether the console can install it itself; `manual` says why not."),
  manual: z.string(),
  command: z.string().describe("What to type instead."),
}).describe("What the version at the top right knows: whether a newer one waits, and where to read about it.")

export const RunnerState = z.object({
  daemon: z.string().describe("`running`, or why it is not: `stopped`, `disabled`, `failed`, `not installed`…"),
  running: z.boolean().describe("Whether anything is in flight: a place taken, or a session written down."),
  places: Places,
  sessions: z.array(Running).describe("The sessions in flight, read from their logs by the server."),
  credits: z.number().describe("When the credits come back, in seconds since the epoch — 0 while there are some."),
  credits_at: z.string().describe("The same moment, as a clock reads it."),
  budget: z.number().describe("`budget.daily_usd` once it is spent — 0 while there is room, or no limit."),
  budget_spent: z.number().describe("What the sessions have cost since midnight."),
  pause: RunnerPause.nullable().describe("Ponos paused as a whole, or None while it works."),
  workspace_root: z.string(),
  interval_seconds: z.int(),
  model: z.string(),
  permission_mode: z.string(),
  claude: z.boolean(),
  version: z.string().describe("The release number and the commit it runs, `0.1.0+1a2b3c4` — or the number alone."),
  commit: RunningCommit.optional().describe("The commit `version` names, for its tooltip — empty outside a git checkout."),
  update: z.string(),
  upgrade: Upgrade.optional().describe("The update the version offers, and how far one is — see `web/upgrade.py`."),
  spend: z.number(),
  handled: z.int(),
  chat: ChatDefaults,
  commands: z.array(z.string()),
  busy: z.boolean(),
})

export const Runs = z.object({
  runs: z.array(Run),
})

export const ServiceLog = z.object({
  path: z.string(),
  lines: z.array(z.string()),
}).describe("The end of `ponos.log`, masked: what `ponos logs --service` prints.")

export const UpgradeProgress = z.object({
  phase: z.enum(["idle", "waiting", "downloading", "installing", "restarting", "done", "failed"]),
  detail: z.string().describe("What it waits for while `waiting`; the version being installed while `installing`."),
  error: z.string(),
  target: z.string().describe("The version being installed, or the one the console came back on."),
  log: z.array(z.string()),
  log_path: z.string(),
}).describe("An update's progress, as the stream carries it.")
