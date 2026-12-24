/**
 * How hard a ticket's session thinks: the levels `claude --effort` takes, and who
 * may ask for the last — `effort.py`.
 *
 * Empty is not a level: nothing is passed, and Claude Code keeps its own default.
 *
 * **`max` is a person's, as Fable is.** It is the one level that spends without a
 * ceiling, so it runs only when somebody chose it on the ticket by hand, in the
 * console. Written by anything else — MCP, the CLI, an `On` prompt, a schedule —
 * it is `xhigh`, capped when it is written, since nothing afterwards can tell who
 * wrote the column.
 *
 * **A level the model does not take is Claude Code's to settle, and it does**: no
 * session fails for it, so nothing is refused here.
 */

import { z } from "zod"

import { Invalid } from "./invalid.ts"
import { said, trim } from "./text.ts"

/** From the lightest to the heaviest, as `claude --effort` spells them. */
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const
export const Effort = z.enum(EFFORTS)
export type Effort = z.infer<typeof Effort>

/** What a `max` nobody chose by hand runs on instead: the heaviest of the others. */
export const INSTEAD_OF_MAX = "xhigh" satisfies Effort

/**
 * Claude Code reads it before `--effort`: left in the environment of the runner, it
 * would silently win over the level chosen on the ticket.
 */
export const EFFORT_VARIABLE = "CLAUDE_CODE_EFFORT_LEVEL"

/** The level a column holds, "" when it is none: a session is never failed for its effort. */
export function knownEffort(value: unknown): Effort | "" {
  return Effort.safeParse(trim(said(value)).toLowerCase()).data ?? ""
}

/** The level somebody wrote, or "" for none; throws on one Claude Code does not know. */
export function givenEffort(value: unknown): Effort | "" {
  const level = trim(said(value)).toLowerCase()
  if (level && !knownEffort(level)) {
    throw new Invalid(`unknown effort “${level}”: ${EFFORTS.join(", ")}, or empty for the default`)
  }
  return knownEffort(level)
}

/** The level a session is given when no person chose it: `max` is `xhigh`. */
export function allowedEffort(level: Effort | ""): Effort | "" {
  return level === "max" ? INSTEAD_OF_MAX : level
}
