/**
 * What surrounds a request before a model reads it, widest first — `prompt._frames`.
 *
 * The order is the point. Who the work is for frames everything; the project's own
 * instructions come next, then what its earlier sessions learned, what is remembered,
 * the files kept for it; the goal says what the task serves; and the role comes last,
 * because its rules must be the last read. A block with nothing to say is not there
 * at all: an empty heading reads as something that went missing.
 */

import { z } from "zod"

import { Agent, Goal } from "./project.ts"
import { trim } from "./text.ts"

export const Context = z.object({
  /** The project's name, "" for a ticket that belongs to none. */
  project: z.string().default(""),
  /** The standing context: who the work is for, the same on every request. */
  standing: z.string().default(""),
  /** The project's standing instructions. */
  brief: z.string().default(""),
  /** What the project's sessions learned and somebody kept. */
  notes: z.array(z.string()).default([]),
  /** Accepted facts from earlier sessions, already bounded by the caller. */
  memories: z.array(z.string()).default([]),
  /** The reference files kept for the project, one line each. */
  library: z.array(z.string()).default([]),
  goal: Goal.prefault({}),
  agent: Agent.prefault({}),
  /** What was said on the ticket, oldest first. */
  comments: z.array(z.string()).default([]),
})
export type Context = z.infer<typeof Context>
export type ContextInput = z.input<typeof Context>

/** The blocks around a request, each ending on a blank line, "" for one with nothing to say. */
export interface Frames {
  /** How a sentence names where the ticket belongs, project or not. */
  scope: string
  standing: string
  project: string
  goal: string
  role: string
  discussion: string
}

function listed(title: string, said: string, items: readonly string[]): string {
  const kept = items.map((item) => trim(item)).filter(Boolean)
  if (kept.length === 0) return ""
  return `# ${title}\n\n${said}\n\n${kept.map((item) => `- ${item}`).join("\n")}\n\n`
}

export function frames(given: ContextInput): Frames {
  const { project, standing, brief, notes, memories, library, goal, agent, comments } = Context.parse(given)
  let aim = ""
  if (trim(goal.name)) {
    aim = `# L'objectif — ${trim(goal.name)}\n\n`
    if (trim(goal.brief)) aim += `${trim(goal.brief)}\n\n`
    const facts = [
      ["Critère", trim(goal.criterion)],
      ["Échéance", trim(goal.due)],
    ].filter(([, value]) => value)
    if (facts.length > 0) aim += `${facts.map(([label, value]) => `- ${label} : ${value}\n`).join("")}\n`
  }
  const discussion =
    "# What has already been said on this ticket\n\n" +
    "Oldest first. An earlier run may have asked a question here and been " +
    "answered since — that answer is part of what you are being asked. If " +
    "what was said last is a question asked of you — what is X, why Y — " +
    "answer it in your report, and when the work is done, end on " +
    "`RESULT: ok`: a question answered is not a reason to stop.\n\n" +
    `${comments.map((line) => `- ${line}`).join("\n")}\n\n`
  return {
    scope: project ? `for the ${project} project` : "that belongs to no project",
    standing: trim(standing) ? `# Who you are working for\n\n${trim(standing)}\n\n` : "",
    project:
      (trim(brief) ? `# About ${project}\n\n${trim(brief)}\n\n` : "") +
      listed(
        `Notes on ${project}`,
        "Kept from earlier tickets of this project; they hold unless the ticket says otherwise.",
        notes,
      ) +
      listed(
        "What you remember",
        "Kept from earlier sessions and conversations; they hold unless the ticket says otherwise.",
        memories,
      ) +
      listed(
        "Reference files",
        "Kept for this project; read one from its path when the ticket needs it. " +
          "They are not in the repository: do not copy them in.",
        library,
      ),
    goal: aim,
    role: trim(agent.brief) ? `# Your role — ${agent.name}\n\n${trim(agent.brief)}\n\n` : "",
    discussion: comments.length > 0 ? discussion : "",
  }
}

/** The whole frame, in reading order: what a prompt or a conversation opens on. */
export function assembleContext(given: ContextInput): string {
  const { standing, project, goal, role, discussion } = frames(given)
  return standing + project + goal + role + discussion
}
