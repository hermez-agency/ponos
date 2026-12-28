import { z } from "zod"

export const HealthNote = z.object({
  name: z.string(),
  said: z.array(z.string()),
})

export const HealthFix = z.object({
  action: z.string(),
  label: z.string(),
  confirm: z.string(),
  missing: z.string(),
  target: z.string(),
}).describe("A fix Ponos can make itself — always asked for before it is made.")

export const HealthCheck = z.object({
  code: z.string(),
  group: z.enum(["board", "github", "claude", "projects", "machine", "settings"]),
  state: z.enum(["ok", "warn", "error", "info"]).describe("`info` is a setting said rather than judged: `ponos doctor`'s grey line, left off the band."),
  title: z.string(),
  said: z.string(),
  params: z.record(z.string(), z.string()),
  cause: z.string(),
  steps: z.array(z.string()),
  url: z.string(),
  evidence: z.string().describe("What a tool printed, quoted — never translated."),
  notes: z.array(HealthNote).describe("What each name in a list is worth: “Agent” and the sentences about it."),
  fix: HealthFix.nullable(),
}).describe("One check of `health.py`: a sentence with `{{name}}` holes, and the params that fill them.")

export const HealthFixed = z.object({
  checks: z.array(HealthCheck),
  problems: z.int(),
  checked_at: z.string(),
  done: z.string().describe("What the fix did."),
}).describe("The report again, once a fix was made.")

export const HealthReport = z.object({
  checks: z.array(HealthCheck),
  problems: z.int(),
  checked_at: z.string(),
}).describe("What is wrong with the installation, checked now — the band over the dashboard.")
