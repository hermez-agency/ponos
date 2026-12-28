import { z } from "zod"

import { Check, PreviewShot } from "./board.ts"

export const ChangedFile = z.object({
  path: z.string(),
  additions: z.int(),
  deletions: z.int(),
}).describe("A file a pull request touches, and by how many lines.")

export const Checks = z.object({
  state: z.enum(["passed", "failed", "pending", "none", "unknown"]),
  link: z.string(),
  listed: z.array(Check),
})

export const Decided = z.object({
  id: z.string(),
  status: z.string().describe("The status as the board spells it."),
  sync: z.literal("pending").optional().describe("On its way to the board, and not there yet: see `web/board.py`."),
  column: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]),
  told: z.array(z.string()).describe("The lines written on the ticket, after the one that says who relayed them."),
  created: z.array(z.string()).describe("The tickets it made, by their page ids."),
}).describe("What a decision did: the move, and what was said or made on the way.")

export const Solution = z.object({
  key: z.string(),
  column: z.enum(["draft", "waiting", "ready", "running", "blocked", "paused", "review", "validated", "done", "cancelled"]).describe("The column the ticket goes to."),
  needs: z.enum(["", "text", "note", "model", "titles"]).describe("What it needs before it can be done: nothing, words, a note, a model, titles."),
  text: z.string().describe("The option's own words, or an instruction ready to edit."),
  number: z.int().describe("The option it is, from 1, for the session's options and points to check."),
  label: z.string().describe("The choice in the runner's words, as the ticket will be told it."),
  tried: z.int().default(0).describe("« Rebase, resolve and fix »: how many times it was asked for already, without a merge."),
  spent: z.boolean().default(false).describe("« Rebase, resolve and fix »: tried as often as it may be — offered, and refused."),
}).describe("One thing a card waiting on you offers — see `decisions.py`.")

export const Question = z.object({
  ask: z.string(),
  mode: z.enum(["yes-no", "choice", "free"]),
  options: z.array(z.string()),
})

export const Decision = z.object({
  id: z.string(),
  column: z.enum(["blocked", "review"]),
  solutions: z.array(Solution),
  category: z.string().optional(),
  declared: z.boolean().optional().describe("Whether the session named the category, rather than its words giving it away."),
  reported: z.boolean().optional().describe("Whether a run said anything at all: a ticket set aside by hand did not."),
  reason: z.string().optional(),
  done: z.string().optional(),
  detail: z.string().optional(),
  profile: z.string().optional().describe("A browser block's profile — see profiles.py — empty for every other stop."),
  url: z.string().optional().describe("The address of the page that stopped a browser block."),
  question: Question.nullable().optional(),
  model: z.string().optional(),
  summary: z.string().optional(),
  facts: z.string().optional(),
  pull_request: z.string().optional(),
  checks: Checks.optional(),
  files: z.array(ChangedFile).optional().describe("What the pull request touches, as GitHub says it when the panel opens."),
  previews: z.array(PreviewShot).optional().describe("The before/after captures of the ticket's pages, when it has any."),
  caveats: z.array(z.string()).optional(),
}).describe("Why a blocked ticket waits, or what a ticket in review brought back. `category` to `model` are a blocked ticket's; `summary` to `caveats`, a reviewed one's.")
