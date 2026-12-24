/**
 * The prompt handed to a session — `prompt.build` and `prompt.conversation`.
 *
 * What surrounds the ticket goes from the widest frame to the narrowest (`frames` of `core`):
 * who you are, the project, the goal, the role — so that the specific is read last and wins
 * when the two disagree.
 */

import { type ContextInput, FACT_LIMIT, frames, NOTE_LIMIT, PER_SESSION, trim, trimEnd } from "@ponos/core"

import { fill, language } from "./fill.ts"
import { heldSecrets, heldWorkers, permissions, type Rules } from "./held.ts"
import { ASKING, CURRENT_RESULT, LESSON, MEMORY, UNSIGNED } from "./sections.ts"
import { FOLLOW_UP } from "./turns.ts"

const NO_BODY = "(the ticket has no description: everything is in the title)"

/** What both prompts say of a ticket. */
interface Subject {
  title: string
  body: string
  url: string
  /** What surrounds it: who it is for, its project, its goal, its role, what was said on it. */
  context: ContextInput
  /** `Voice.instruction`: "" keeps the rule the template carries. */
  language?: string
}

export interface TicketTold extends Subject {
  repo: string
  branch: string
  base: string
  /** What is already on its branch. */
  resumed?: string
  /** What its type adds: `kindSection` and what is kept beside it. */
  kind?: string
  rules?: Rules
  /** The names of the vault's keys it is given, and of their addresses. */
  secrets?: readonly string[]
  addresses?: readonly string[]
  workers?: number
  /** Whether its commits may name Claude: `[claude] attribution`. */
  signed?: boolean
}

export function ticketPrompt(template: string, told: TicketTold): string {
  const { scope, standing, project, goal, role, discussion } = frames(told.context)
  const { kind = "", secrets = [], addresses = [] } = told
  const rules = permissions(told.rules)
  let text = fill(template, {
    project: told.context.project || "no project",
    scope,
    context: standing,
    brief: project,
    goal,
    agent: role,
    permissions: rules,
    comments: discussion,
    language: language(told.language),
    title: told.title,
    body: trim(told.body) || NO_BODY,
    repo: told.repo,
    branch: told.branch,
    base: told.base,
    url: told.url,
    resumed: told.resumed ?? "",
    kind: kind ? `\n${kind}` : "",
    asking: ASKING,
  })
  const add = (section: string) => {
    if (section) text = `${trimEnd(text)}\n${section}`
  }
  const own = (name: string, section: string) => {
    // A prompt file of your own, older than that section: said at its end rather than never.
    if (section && !template.includes(name)) add(`\n${section}`)
  }
  add(fill(MEMORY, { count: PER_SESSION, limit: FACT_LIMIT }))
  if (!told.signed) add(`\n${UNSIGNED}`)
  own("{permissions}", `${trimEnd(rules)}\n`)
  own("{goal}", goal && `${trimEnd(goal)}\n`)
  if (discussion) add(fill(LESSON, { limit: NOTE_LIMIT }))
  own("{kind}", kind)
  const share = heldWorkers(told.workers ?? 0)
  if (share) add(`\n${share}`)
  const held = heldSecrets(secrets, addresses)
  if (held) add(`\n${held}`)
  return text
}

/** The result a ticket already has, for its next session — or nothing. */
export function currentResult(text: string, version: number): string {
  return trim(text) ? fill(CURRENT_RESULT, { text: trim(text), version }) : ""
}

export interface MessageTold extends Subject {
  /** Where it answers from: a repository it may read, or nowhere. */
  where: string
  message: string
  /** What was said in that thread, oldest first. */
  thread?: readonly string[]
}

const MESSAGE_HEADING = "# The message to answer\n\n"

/**
 * The prompt that answers one comment: the frames of a ticket, because the thing answering is
 * the one that does the work. The thread sits closest to the message: it is the
 * conversation being had, where the rest is the ticket's history.
 */
export function messagePrompt(template: string, told: MessageTold): string {
  // What the project learned and keeps is for whoever works on it, not for an answer.
  const around = { ...told.context, goal: {}, notes: [], memories: [], library: [] }
  const { scope, standing, project, role, discussion } = frames(around)
  const { thread = [] } = told
  return fill(template, {
    project: told.context.project || "no project",
    scope,
    context: standing,
    brief: project,
    agent: role,
    comments: discussion,
    language: language(told.language),
    thread:
      thread.length > 0
        ? "# This thread so far\n\n" +
          "Oldest first. “you” is what you said in it.\n\n" +
          `${thread.map((line) => `- ${line}`).join("\n")}\n\n`
        : "",
    title: told.title,
    body: trim(told.body) || NO_BODY,
    where: told.where,
    url: told.url,
    message: trim(told.message),
  })
}

/**
 * The message a built conversation prompt is about to answer: a resumed session has all the
 * rest already.
 */
export function messageIn(prompt: string): string {
  const [, after] = prompt.split(MESSAGE_HEADING, 2)
  if (after === undefined) return trim(prompt)
  return trim(after.split("\n# What is expected", 1)[0] ?? "")
}

/** The next turn of a conversation the session already has the frame for. */
export function followUp(message: string, instruction = ""): string {
  return fill(FOLLOW_UP, { message, language: language(instruction) })
}
