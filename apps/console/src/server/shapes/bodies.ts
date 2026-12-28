import { z } from "zod"

/** Sent, and never answered. */
const SECRET = { format: "password", writeOnly: true }

export const After = z.looseObject({
  after: z.union([z.array(z.string()), z.string()]).default([]),
})

export const Branch = z.looseObject({
  text: z.string().default(""),
  position: z.int().default(0),
})

export const BrowserAction = z.object({
  action: z.string().default(""),
  x: z.number().default(0),
  y: z.number().default(0),
  text: z.string().default(""),
  key: z.string().default(""),
  url: z.string().default(""),
})

export const BrowserOpen = z.object({
  project: z.string().default(""),
  url: z.string().default(""),
})

export const BrowserReset = z.object({
  project: z.string().default(""),
})

export const Chosen = z.looseObject({
  key: z.string().default(""),
  number: z.int().nullable().default(0),
  text: z.string().default(""),
  model: z.string().default(""),
  titles: z.array(z.string()).nullable().optional(),
})

export const Endpoint = z.looseObject({
  endpoint: z.string().default(""),
})

export const ExportAsked = z.looseObject({
  categories: z.array(z.string()).nullable().optional(),
})

export const Halting = z.looseObject({
  mode: z.string().default("drain"),
  until: z.string().default(""),
})

export const Invite = z.looseObject({
  role: z.string().default("member"),
})

export const Launch = z.looseObject({
  force: z.boolean().default(false),
})

export const Line = z.looseObject({
  line: z.string().default(""),
})

export const MachineOpen = z.looseObject({
  door: z.string().default(""),
  code: z.string().default(""),
  profile: z.string().default(""),
}).describe("Which door, the second factor's code when there is one, and a profile to open on the desktop.")

export const MachineUnblock = z.looseObject({
  code: z.string().default(""),
}).describe("The second factor's code, when there is one.")

export const Model = z.looseObject({
  model: z.string().default(""),
})

export const Move = z.looseObject({
  column: z.string().default(""),
  from: z.string().nullable().optional(),
})

export const NewChat = z.looseObject({
  like: z.string().default(""),
}).describe("The conversation the page leaves: the new one starts on its model.")

export const NewTicket = z.looseObject({
  title: z.string().default(""),
  body: z.string().default(""),
  project: z.string().default(""),
  ready: z.boolean().default(true),
  priority: z.unknown().default(""),
  type: z.string().default(""),
  model: z.string().default(""),
  effort: z.string().default(""),
  subtype: z.string().default(""),
  on: z.string().default(""),
  goal: z.string().default(""),
  plan: z.boolean().default(false),
  attempts: z.unknown().default(1),
  validation: z.string().default(""),
  scheduled: z.string().default(""),
  after: z.union([z.array(z.string()), z.string()]).default([]),
})

export const On = z.looseObject({
  on: z.string().default(""),
})

export const OrcaSwitch = z.looseObject({
  on: z.boolean(),
})

export const Organisation = z.looseObject({
  organisation: z.string().default(""),
  origin: z.enum(["setup", "settings"]).default("settings"),
})

export const Probe = z.looseObject({
  target: z.string().default(""),
})

export const ProjectLink = z.looseObject({
  project: z.string().default(""),
})

export const PushKeys = z.looseObject({
  p256dh: z.string().default(""),
  auth: z.string().default(""),
})

export const Read = z.looseObject({
  id: z.int().nullable().optional(),
})

export const Duplicated = z.looseObject({
  name: z.string().default("").describe("What the copy is called; empty, the name of the original and « (copy) »."),
})

export const Resumed = z.looseObject({
  node: z.string().default("").describe("The step it begins again at."),
})

export const Role = z.looseObject({
  role: z.string().default(""),
})

export const RunAgentInput = z.looseObject({
  threadId: z.string().default(""),
  runId: z.string().default(""),
  messages: z.array(z.unknown()).optional(),
  forwardedProps: z.record(z.string(), z.unknown()).nullable().optional(),
}).describe("What an AG-UI client posts to start a run: see `run_chat`.")

export const Scheduled = z.looseObject({
  scheduled: z.string().default(""),
})

export const Scope = z.looseObject({
  project: z.string().nullable().optional(),
})

export const Sent = z.looseObject({
  text: z.string().default(""),
  attachments: z.array(z.string()).nullable().optional(),
})

export const Slug = z.looseObject({
  slug: z.string().default(""),
})

export const Spoken = z.looseObject({
  text: z.string().default(""),
  mode: z.string().default(""),
})

export const Subscribed = z.looseObject({
  endpoint: z.string().default(""),
  keys: PushKeys.optional(),
  label: z.string().default(""),
})

export const Text = z.looseObject({
  text: z.string().default(""),
})

export const Title = z.looseObject({
  title: z.string().default(""),
})

export const VaultChange = z.object({
  value: z.string().meta(SECRET).nullable().optional(),
  user: z.string().meta(SECRET).nullable().optional(),
  password: z.string().meta(SECRET).nullable().optional(),
  confirm: z.string().meta(SECRET).default(""),
  projects: z.array(z.string()).nullable().optional(),
  description: z.string().nullable().optional(),
  expires: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
})

export const VaultNew = z.object({
  value: z.string().meta(SECRET).nullable().optional(),
  user: z.string().meta(SECRET).nullable().optional(),
  password: z.string().meta(SECRET).nullable().optional(),
  confirm: z.string().meta(SECRET).default(""),
  name: z.string().default(""),
  kind: z.string().default("token"),
  projects: z.array(z.string()).nullable().optional(),
  description: z.string().default(""),
  expires: z.string().default(""),
  url: z.string().default(""),
})

export const VaultRevoke = z.object({
  confirm: z.string().meta(SECRET).default(""),
})

export const VaultUnlock = z.object({
  password: z.string().meta(SECRET).default(""),
})
