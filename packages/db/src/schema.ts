import { blob, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core"

// The keys are the columns' own names: they are the words of the API too. Only what
// a query needs is said; keys over several columns, uniqueness and references are the
// file's, in baseline.ts.

// -- ponos.db

export const accounts = sqliteTable("accounts", {
  id: integer().primaryKey(),
  email: text().notNull(),
  name: text().notNull(),
  digest: text().notNull(),
  role: text().notNull(),
  created: text().notNull(),
})

export const audit = sqliteTable("audit", {
  id: integer().primaryKey(),
  ticket: text().notNull(),
  at: text().notNull(),
  who: text().notNull().default(""),
  email: text().notNull().default(""),
  action: text().notNull(),
  detail: text().notNull().default(""),
})

export const baseRepairs = sqliteTable("base_repairs", {
  repository: text().notNull(),
  base: text().notNull(),
  ticket: text().notNull(),
})

export const baseWaits = sqliteTable("base_waits", {
  ticket: text().primaryKey(),
  base: text().notNull(),
  url: text().notNull(),
  names: text().notNull().default(""),
})

export const billingHolds = sqliteTable("billing_holds", {
  account: text().primaryKey(),
  name: text().notNull(),
  reason: text().notNull().default(""),
  since: text().notNull(),
  probed: real().notNull().default(0),
})

export const billingWaits = sqliteTable("billing_waits", {
  ticket: text().primaryKey(),
  account: text().notNull(),
  at: real().notNull().default(0),
})

export const boardComments = sqliteTable("board_comments", {
  id: text().primaryKey(),
  page: text().notNull(),
  at: text().notNull(),
  author: text().notNull().default(""),
  discussion: text().notNull().default(""),
  body: text().notNull().default(""),
})

export const boardPages = sqliteTable("board_pages", {
  id: text().primaryKey(),
  collection: text().notNull(),
  title: text().notNull().default(""),
  properties: text().notNull().default("{}"),
  body: text().notNull().default(""),
  created: text().notNull(),
  edited: text().notNull(),
  cover: text().notNull().default(""),
  icon: text().notNull().default(""),
  trashed: integer({ mode: "boolean" }).notNull().default(false),
})

export const browserHolds = sqliteTable("browser_holds", {
  profile: text().primaryKey(),
  holder: text().notNull(),
  ticket: text().notNull().default(""),
  who: text().notNull().default(""),
  since: text().notNull(),
})

export const chats = sqliteTable("chats", {
  id: text().primaryKey(),
  title: text().notNull().default(""),
  model: text().notNull().default(""),
  project: text().notNull().default(""),
  claude: text().notNull().default(""),
  turns: integer().notNull().default(0),
  folder: text().notNull().default(""),
  created: text().notNull().default(""),
  updated: text().notNull().default(""),
  messages: text().notNull().default("[]"),
  renamed: integer({ mode: "boolean" }).notNull().default(false),
})

export const ci = sqliteTable("ci", {
  ticket: text().primaryKey(),
  url: text().notNull(),
  head: text().notNull().default(""),
  state: text().notNull().default(""),
  checks: text().notNull().default("[]"),
  since: real().notNull().default(0),
  asked: real().notNull().default(0),
})

export const claims = sqliteTable("claims", {
  ticket: text().primaryKey(),
  status: text().notNull(),
})

export const digests = sqliteTable("digests", {
  period: text().primaryKey(),
  at: text().notNull().default(""),
})

export const forks = sqliteTable("forks", {
  ticket: text().primaryKey(),
  run: integer().notNull(),
  position: integer().notNull(),
  session: text().notNull(),
  anchor: text().notNull(),
  message: text().notNull().default(""),
  at: text().notNull(),
})

export const held = sqliteTable("held", {
  ticket: text().primaryKey(),
  reason: text().notNull(),
  detail: text().notNull().default(""),
})

export const history = sqliteTable("history", {
  id: integer().primaryKey(),
  at: text().notNull().default(""),
  ticket: text().notNull().default(""),
  status: text().notNull().default(""),
  kind: text().notNull().default(""),
  project: text().notNull().default(""),
  seconds: real(),
  cost_usd: real(),
  entry: text().notNull(),
  code: text().notNull().default(""),
})

export const hookEvents = sqliteTable("hook_events", {
  hook: text().notNull(),
  event: text().notNull(),
  at: text().notNull(),
  ticket: text().notNull().default(""),
})

export const hooks = sqliteTable("hooks", {
  id: text().primaryKey(),
  digest: text().notNull(),
  name: text().notNull(),
  preset: text().notNull().default("generic"),
  project: text().notNull().default(""),
  kind: text().notNull().default(""),
  subtype: text().notNull().default(""),
  priority: integer().notNull().default(50),
  status: text().notNull().default("draft"),
  title: text().notNull().default(""),
  brief: text().notNull().default(""),
  event: text().notNull().default(""),
  per_hour: integer().notNull().default(10),
  created_at: text().notNull(),
  revoked_at: text(),
})

export const ideaBatches = sqliteTable("idea_batches", {
  id: integer().primaryKey(),
  scope: text().notNull(),
  project: text().notNull().default(""),
  model: text().notNull().default(""),
  created_at: text().notNull(),
  count: integer().notNull().default(0),
  cost_usd: real(),
  error: text().notNull().default(""),
})

export const ideaPasses = sqliteTable("idea_passes", {
  id: integer().primaryKey(),
  at: text().notNull(),
  found: integer().notNull().default(0),
  cost_usd: real().notNull().default(0),
  projects: integer().notNull().default(0),
  skipped: text().notNull().default("{}"),
  error: text().notNull().default(""),
})

export const ideaPlan = sqliteTable("idea_plan", {
  signature: text().notNull(),
  next_at: text().notNull(),
})

export const ideas = sqliteTable("ideas", {
  id: integer().primaryKey(),
  batch: integer(),
  scope: text().notNull(),
  project: text().notNull().default(""),
  kind: text().notNull(),
  title: text().notNull(),
  description: text().notNull().default(""),
  detail: text().notNull().default("{}"),
  status: text().notNull().default("proposed"),
  ticket: text().notNull().default(""),
  created: text().notNull().default(""),
  cost_usd: real(),
  created_at: text().notNull(),
  decided_at: text(),
  origin: text().notNull().default("ponos"),
  author: text().notNull().default(""),
  author_avatar: text().notNull().default(""),
  edited_by: text().notNull().default(""),
  edited_by_avatar: text().notNull().default(""),
  edited_at: text(),
  changed_at: text(),
  category: text().notNull().default(""),
  score: integer(),
})

export const images = sqliteTable("images", {
  key: text().primaryKey(),
  entry: text().notNull(),
})

export const invitations = sqliteTable("invitations", {
  id: integer().primaryKey(),
  digest: text().notNull(),
  role: text().notNull(),
  made_by: text().notNull().default(""),
  created: text().notNull(),
  expires: text().notNull(),
})

export const kindSwitches = sqliteTable("kind_switches", {
  ticket: text().primaryKey(),
  at: text().notNull().default(""),
})

export const libraryFiles = sqliteTable("library_files", {
  id: integer().primaryKey(),
  name: text().notNull(),
  description: text().notNull().default(""),
  tags: text().notNull().default("[]"),
  projects: text().notNull().default("[]"),
  stored: text().notNull(),
  size: integer().notNull().default(0),
  created: text().notNull(),
  updated: text().notNull(),
})

export const machineOpenings = sqliteTable("machine_openings", {
  id: integer().primaryKey(),
  at: text().notNull(),
  who: text().notNull(),
  door: text().notNull(),
  address: text().notNull().default(""),
  profile: text().notNull().default(""),
})

export const mcpCalls = sqliteTable("mcp_calls", {
  id: integer().primaryKey(),
  at: text().notNull(),
  client: text().notNull().default(""),
  name: text().notNull().default(""),
  tool: text().notNull(),
  arguments: text().notNull().default("{}"),
  outcome: text().notNull().default(""),
})

export const mcpClients = sqliteTable("mcp_clients", {
  id: text().primaryKey(),
  name: text().notNull().default(""),
  redirect_uris: text().notNull().default("[]"),
  secret: text().notNull().default(""),
  created_at: text().notNull(),
})

export const mcpTokens = sqliteTable("mcp_tokens", {
  id: integer().primaryKey(),
  hash: text().notNull(),
  kind: text().notNull(),
  client: text().notNull(),
  scope: text().notNull().default(""),
  detail: text().notNull().default("{}"),
  created_at: text().notNull(),
  expires_at: text(),
  revoked_at: text(),
})

export const memories = sqliteTable("memories", {
  id: integer().primaryKey(),
  text: text().notNull(),
  kind: text().notNull().default("preference"),
  scope: text().notNull().default(""),
  source: text().notNull().default("manual"),
  source_ref: text().notNull().default(""),
  status: text().notNull().default("accepted"),
  mark: text().notNull(),
  created: text().notNull(),
  updated: text().notNull(),
})

export const memoryOptions = sqliteTable("memory_options", {
  name: text().primaryKey(),
  value: text().notNull().default(""),
})

export const mends = sqliteTable("mends", {
  ticket: text().notNull(),
  head: text().notNull(),
  at: text().notNull().default(""),
})

export const migrations = sqliteTable("migrations", {
  name: text().primaryKey(),
  at: text().notNull().default(""),
})

export const networkRetries = sqliteTable("network_retries", {
  ticket: text().primaryKey(),
  attempts: integer().notNull().default(0),
})

export const notifications = sqliteTable("notifications", {
  id: integer().primaryKey(),
  kind: text().notNull(),
  ticket: text().notNull(),
  title: text().notNull().default(""),
  at: text().notNull(),
  read_at: text().notNull().default(""),
})

export const occurrences = sqliteTable("occurrences", {
  id: integer().primaryKey(),
  schedule: text().notNull(),
  at: text().notNull(),
  outcome: text().notNull(),
  ticket: text().notNull().default(""),
  title: text().notNull().default(""),
  reason: text().notNull().default(""),
  run: text().notNull().default(""),
})

export const phases = sqliteTable("phases", {
  ticket: text().primaryKey(),
  phase: text().notNull(),
  detail: text().notNull().default(""),
  since: text().notNull(),
})

export const places = sqliteTable("places", {
  id: integer().primaryKey(),
  snapshot: text().notNull().default("{}"),
  at: text().notNull(),
})

export const prReviews = sqliteTable("pr_reviews", {
  ticket: text().primaryKey(),
  url: text().notNull(),
  review_id: integer().notNull().default(0),
  comment_id: integer().notNull().default(0),
  asked: real().notNull().default(0),
  pending: text().notNull().default("[]"),
  brief: text().notNull().default(""),
})

export const projectSettings = sqliteTable("project_settings", {
  project: text().primaryKey(),
  name: text().notNull().default(""),
  settings: text().notNull().default("{}"),
})

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  endpoint: text().primaryKey(),
  p256dh: text().notNull(),
  auth: text().notNull(),
  label: text().notNull().default(""),
  who: text().notNull().default(""),
  created: text().notNull(),
})

export const rebases = sqliteTable("rebases", {
  ticket: text().primaryKey(),
  count: integer().notNull(),
})

export const replyLog = sqliteTable("reply_log", {
  ticket: text().notNull(),
  at: text().notNull(),
})

export const replyStops = sqliteTable("reply_stops", {
  ticket: text().primaryKey(),
  at: text().notNull(),
  after: integer().notNull().default(0),
})

export const reviewedHeads = sqliteTable("reviewed_heads", {
  ticket: text().primaryKey(),
  head: text().notNull(),
  at: text().notNull().default(""),
})

export const reworks = sqliteTable("reworks", {
  ticket: text().primaryKey(),
  count: integer().notNull().default(0),
  base_said: integer({ mode: "boolean" }).notNull().default(false),
})

export const runs = sqliteTable("runs", {
  id: integer().primaryKey(),
  ticket: text().notNull(),
  title: text().notNull().default(""),
  kind: text().notNull().default(""),
  project: text().notNull().default(""),
  agent: text().notNull().default(""),
  session: text().notNull().default(""),
  log: text().notNull().default(""),
  started_at: text().notNull(),
  ended_at: text(),
  status: text(),
  reason: text().notNull().default(""),
  cost_usd: real(),
  model: text().notNull().default(""),
  chosen: integer({ mode: "boolean" }).notNull().default(false),
  escalated: integer({ mode: "boolean" }).notNull().default(false),
  reported: text().notNull().default(""),
  code: text().notNull().default(""),
  subtype: text().notNull().default(""),
  report: text().notNull().default(""),
  parent: integer(),
  parent_position: integer(),
  effort: text().notNull().default(""),
})

export const scheduleSlots = sqliteTable("schedule_slots", {
  schedule: text().notNull(),
  due: text().notNull(),
  at: text().notNull(),
})

export const schedulesToReview = sqliteTable("schedules_to_review", {
  schedule: text().primaryKey(),
  at: text().notNull().default(""),
})

export const sessions = sqliteTable("sessions", {
  session: text().primaryKey(),
  ticket: text().notNull().default(""),
  handle: text().notNull(),
  job: text().notNull().default(""),
  started: text().notNull(),
})

export const skillFiles = sqliteTable("skill_files", {
  skill: integer().notNull(),
  path: text().notNull(),
  content: blob({ mode: "buffer" }).notNull(),
})

export const skills = sqliteTable("skills", {
  id: integer().primaryKey(),
  name: text().notNull(),
  description: text().notNull().default(""),
  enabled: integer({ mode: "boolean" }).notNull().default(true),
  scope: text().notNull().default("[]"),
  created: text().notNull(),
  updated: text().notNull(),
})

export const spending = sqliteTable("spending", {
  id: integer().primaryKey(),
  at: text().notNull(),
  ticket: text().notNull().default(""),
  cost_usd: real().notNull(),
})

export const steps = sqliteTable("steps", {
  id: integer().primaryKey(),
  run: integer().notNull(),
  position: integer().notNull(),
  at: text().notNull(),
  kind: text().notNull(),
  text: text().notNull().default(""),
  tool: text().notNull().default(""),
  cost_usd: real(),
  anchor: text().notNull().default(""),
})

export const syncJournal = sqliteTable("sync_journal", {
  id: integer().primaryKey(),
  at: text().notNull().default(""),
  what: text().notNull().default(""),
  collection: text().notNull().default(""),
  page: text().notNull().default(""),
  title: text().notNull().default(""),
  detail: text().notNull().default(""),
})

export const ticketAfter = sqliteTable("ticket_after", {
  ticket: text().notNull(),
  after: text().notNull(),
})

export const ticketComments = sqliteTable("ticket_comments", {
  id: integer().primaryKey(),
  ticket: text().notNull(),
  discussion: text().notNull().default(""),
  author: text().notNull().default(""),
  text: text().notNull(),
  at: text().notNull(),
  session: text().notNull().default(""),
})

export const ticketCounters = sqliteTable("ticket_counters", {
  prefix: text().primaryKey(),
  last: integer().notNull().default(0),
})

export const ticketMoves = sqliteTable("ticket_moves", {
  id: integer().primaryKey(),
  ticket: text().notNull(),
  at: text().notNull(),
  old: text().notNull().default(""),
  new: text().notNull().default(""),
})

export const ticketPrefixes = sqliteTable("ticket_prefixes", {
  project: text().primaryKey(),
  prefix: text().notNull(),
})

export const ticketResults = sqliteTable("ticket_results", {
  id: integer().primaryKey(),
  ticket: text().notNull(),
  version: integer().notNull(),
  text: text().notNull(),
  source: text().notNull().default("session"),
  author: text().notNull().default(""),
  note: text().notNull().default(""),
  at: text().notNull(),
})

export const tickets = sqliteTable("tickets", {
  id: text().primaryKey(),
  title: text().notNull().default(""),
  project: text().notNull().default(""),
  status: text().notNull().default("draft"),
  priority: integer().notNull().default(50),
  kind: text().notNull().default(""),
  subtype: text().notNull().default(""),
  mission: text().notNull().default(""),
  journal: text().notNull().default(""),
  pull_request: text().notNull().default(""),
  session: text().notNull().default(""),
  agent: text().notNull().default(""),
  model: text().notNull().default(""),
  progress: text().notNull().default(""),
  block: text().notNull().default(""),
  ci: text().notNull().default(""),
  on_change: text().notNull().default(""),
  cost: real().notNull().default(0),
  duration: real().notNull().default(0),
  due: text().notNull().default(""),
  scheduled: text().notNull().default(""),
  waiting: integer({ mode: "boolean" }).notNull().default(false),
  plan_first: integer({ mode: "boolean" }).notNull().default(false),
  created_at: text().notNull(),
  edited_at: text().notNull(),
  role: text().notNull().default(""),
  goal: text().notNull().default(""),
  attempts: integer().notNull().default(1),
  twin: text().notNull().default(""),
  result: text().notNull().default(""),
  validation: text().notNull().default(""),
  prefix: text().notNull().default(""),
  number: integer().notNull().default(0),
  effort: text().notNull().default(""),
})

export const transitions = sqliteTable("transitions", {
  id: integer().primaryKey(),
  ticket: text().notNull(),
  title: text().notNull().default(""),
  project: text().notNull().default(""),
  old: text().notNull().default(""),
  new: text().notNull().default(""),
  depth: integer().notNull().default(0),
  state: text().notNull().default("pending"),
  seen_at: text().notNull().default(""),
  started_at: text().notNull().default(""),
  ended_at: text().notNull().default(""),
  cost_usd: real(),
  seconds: real(),
  session: text().notNull().default(""),
  result: text().notNull().default(""),
})

export const waits = sqliteTable("waits", {
  what: text().primaryKey(),
  until: real().notNull(),
  since: real().notNull().default(0),
})

export const watched = sqliteTable("watched", {
  ticket: text().primaryKey(),
  status: text().notNull().default(""),
  depth: integer().notNull().default(0),
  at: text().notNull().default(""),
})

export const workflowRuns = sqliteTable("workflow_runs", {
  id: text().primaryKey(),
  workflow: text().notNull(),
  name: text().notNull(),
  project: text().notNull(),
  graph: text().notNull(),
  status: text().notNull(),
  note: text().notNull().default(""),
  detail: text().notNull().default(""),
  created_at: text().notNull(),
  ended_at: text().notNull().default(""),
  schedule: text().notNull().default(""),
  ticket: text().notNull().default(""),
  given: text().notNull().default(""),
})

export const workflowSteps = sqliteTable("workflow_steps", {
  run: text().notNull(),
  node: text().notNull(),
  status: text().notNull().default("pending"),
  ticket: text().notNull().default(""),
  made: integer({ mode: "boolean" }).notNull().default(false),
  output: text().notNull().default(""),
  reason: text().notNull().default(""),
  tries: integer().notNull().default(0),
  retry_at: real().notNull().default(0),
})

export const workflows = sqliteTable("workflows", {
  id: text().primaryKey(),
  name: text().notNull(),
  project: text().notNull(),
  graph: text().notNull(),
  created_at: text().notNull(),
  edited_at: text().notNull(),
})

export const writeUps = sqliteTable("write_ups", {
  ticket: text().primaryKey(),
  at: text().notNull().default(""),
})

// -- vault.db

export const vaultEntries = sqliteTable("entries", {
  id: text().primaryKey(),
  name: text().notNull(),
  kind: text().notNull(),
  projects: text().notNull(),
  description: text().notNull().default(""),
  expires: text().notNull().default(""),
  created: text().notNull(),
  updated: text().notNull(),
  print: text().notNull().default(""),
  url: text().notNull().default(""),
  nonce: blob({ mode: "buffer" }).notNull(),
  sealed: blob({ mode: "buffer" }).notNull(),
})

export const vaultJournal = sqliteTable("journal", {
  id: integer().primaryKey(),
  entry: text().notNull(),
  name: text().notNull(),
  action: text().notNull(),
  by: text().notNull().default(""),
  ticket: text().notNull().default(""),
  project: text().notNull().default(""),
  detail: text().notNull().default(""),
  at: text().notNull(),
})

export const vaultMeta = sqliteTable("meta", {
  key: text().primaryKey(),
  nonce: blob({ mode: "buffer" }).notNull(),
  sealed: blob({ mode: "buffer" }).notNull(),
})

export const vaultOwn = sqliteTable("own", {
  name: text().primaryKey(),
  updated: text().notNull(),
  nonce: blob({ mode: "buffer" }).notNull(),
  sealed: blob({ mode: "buffer" }).notNull(),
})
