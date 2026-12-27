/**
 * A ticket as the board keeps it, and the few readings of it every part needs —
 * `tickets.Record` and `ticket.py`.
 *
 * The keys are the ones of `ponos.db` and of the console's API, snake case included:
 * the same row is written by the Python runner until the switch, and a second
 * spelling of each column would be one more table to keep right. What a ticket
 * becomes once a run has taken it on (`Job`) comes with the runs (PON-876).
 */

import { z } from "zod"

import { KINDS, STATUS } from "./board.ts"
import { EFFORTS } from "./effort.ts"
import { Invalid } from "./invalid.ts"
import { ascii, head, lines, trim, trimEnd } from "./text.ts"

/** `""` inherits the project's or the file's « Force validated »; the two others overrule them. */
export const VALIDATIONS = ["", "forced", "free"] as const

/** What a ticket may say of its validation, or what makes one: "" to inherit, "forced" or "free". */
export function givenValidation(given: string): (typeof VALIDATIONS)[number] {
  const word = trim(given).toLowerCase()
  const meant = new Map([["inherit", ""], ["inherited", ""], ["on", "forced"], ["off", "free"]]).get(word) ?? word
  const known = VALIDATIONS.find((one) => one === meant)
  if (known === undefined) throw new Invalid(`unknown validation “${given}”: inherit, forced or free`)
  return known
}

export const Ticket = z.object({
  id: z.string().min(1),
  title: z.string().default(""),
  /** The page of its project: see `projectless.ts`. */
  project: z.string().default(""),
  status: z.enum(STATUS).default("draft"),
  priority: z.int().min(0).max(100).default(50),
  kind: z.enum(["", ...KINDS]).default(""),
  subtype: z.string().default(""),
  mission: z.string().default(""),
  result: z.string().default(""),
  journal: z.string().default(""),
  pull_request: z.string().default(""),
  session: z.string().default(""),
  agent: z.string().default(""),
  model: z.string().default(""),
  effort: z.enum(["", ...EFFORTS]).default(""),
  progress: z.string().default(""),
  /** Why it stopped: a code of `blocks.ts`. */
  block: z.string().default(""),
  ci: z.string().default(""),
  on_change: z.string().default(""),
  /** In dollars. */
  cost: z.number().default(0),
  /** In minutes. */
  duration: z.number().default(0),
  due: z.string().default(""),
  scheduled: z.string().default(""),
  role: z.string().default(""),
  goal: z.string().default(""),
  waiting: z.boolean().default(false),
  plan_first: z.boolean().default(false),
  attempts: z.int().default(1),
  twin: z.string().default(""),
  validation: z.enum(VALIDATIONS).default(""),
  /** The id said out loud, `PON-142`, written once with the ticket: see `publicId`. */
  prefix: z.string().default(""),
  number: z.int().default(0),
  created_at: z.string().default(""),
  edited_at: z.string().default(""),
  /** The tickets it waits for. */
  after: z.array(z.string()).default([]),
})
export type Ticket = z.infer<typeof Ticket>

/** `PON-142`, or "" for a ticket built by hand, which has no number. */
export function publicId(ticket: Pick<Ticket, "prefix" | "number">): string {
  return ticket.number ? `${ticket.prefix}-${ticket.number}` : ""
}

/** What a prompt says of where the ticket is: its page, and the id to name it by. */
export function addressOf(url: string, id: string): string {
  if (!id) return url
  return `${url}\n- Public id: ${id} — name the ticket by it in your messages, not by its long id`
}

/** Never "": a card, a branch and a message all need something to call a ticket by. */
export function titleOf({ title }: Pick<Ticket, "title">): string {
  return title || "(untitled ticket)"
}

/** The title, then the id said out loud: what a notification calls the ticket. */
export function calledTicket(title: string, id: string): string {
  const named = titleOf({ title })
  return id ? `${named} (${id})` : named
}

/**
 * Eight characters that actually tell two tickets apart. Page ids are time-ordered:
 * two tickets created the same day share a long *prefix*, and once shared a scratch
 * directory for it. The tail is where the entropy is.
 */
export function shortId(pageId: string): string {
  return pageId.replaceAll("-", "").slice(-8)
}

/**
 * A ticket body that says nothing, template headings included. They are not blank
 * text, so they would travel into the prompt as noise and stop the "everything is in
 * the title" fallback from firing.
 */
export function isBlank(body: string): boolean {
  return lines(body)
    .map((line) => trim(line))
    .every((line) => !line || line.startsWith("#") || /^-+$/.test(line))
}

/** A title as a branch or a file is named by it. */
export function slugify(text: string, limit = 40): string {
  const slug = trim(ascii(text).replace(/[^a-zA-Z0-9]+/g, "-"), "-").toLowerCase()
  return trimEnd(head(slug, limit), "-") || "ticket"
}
