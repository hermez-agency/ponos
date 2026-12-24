/* How hard a session thinks — `claude --effort` —, as the console says it.
 *
 * The levels are `effort.py`'s; empty is none of them, and Claude Code keeps
 * its default. Imports nothing, like `thinking.ts`, so that `node --test`
 * reads it as it is: what is returned are keys of the dictionary. */

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const

/** A level as a choice in the field named « Effort ». */
const CHOICES: Record<string, string> = {
  "": "Default",
  low: "Low effort",
  medium: "Medium effort",
  high: "High effort",
  xhigh: "Very high effort",
  max: "Maximum effort",
}

/** A level said on its own, away from that name: a run's line, the audit. */
const SAID: Record<string, string> = {
  low: "low effort",
  medium: "medium effort",
  high: "high effort",
  xhigh: "very high effort",
  max: "maximum effort",
}

export const effortChoice = (level: string): string => CHOICES[level] ?? level
export const effortSaid = (level: string): string => SAID[level] ?? level

/** What Claude Code does of this level on this model, when it is not simply to take it.
 *
 * Read off the requests the CLI sends (see `effort.py`): never a failure, so a
 * sentence beside the choice rather than a choice taken away. Empty when the
 * level is taken as it is, and when nothing is known against it. */
export function effortNote(model: string, level: string): string {
  if (!level) return ""
  const name = model.toLowerCase()
  if (name.includes("/") && !name.startsWith("claude/"))
    return "This model may not take an effort: the session then runs without it."
  if (/(haiku|sonnet)-4-5/.test(name)) return "This model has no effort levels: it runs as it does by default."
  if (level === "xhigh" && /(opus|sonnet)-4-6/.test(name)) return "This model stops at high effort: it runs at that level."
  if (level === "max") return "The longest and most expensive: only a person chooses it, here."
  return ""
}
