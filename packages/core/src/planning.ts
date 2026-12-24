/**
 * « Plan d'abord »: a ticket that says how it will be done before doing it — `planning.py`.
 *
 * Ticked, its first session runs in Claude Code's plan mode, and ends on its plan. The runner
 * makes a yes-no question of it, answered wherever a question is: a yes runs the ticket the
 * ordinary way with the plan in its prompt, anything else is an amendment, and the next session
 * plans again with it.
 *
 * **The plan is kept in the report, and nowhere else**: under a heading of its own, last in
 * the comment, so that a report read back after a restart still means something.
 */

import { decide } from "./question-reading.ts"
import { flat, head, length, lines, trim, trimEnd } from "./text.ts"
import { isOurs, relayedWords, type Spoken } from "./threads.ts"
import { every, isReport } from "./voice.ts"

/** The permission mode a planning session runs under: every edit is refused. */
export const PLANNING_MODE = "plan"
/** Past it, in characters, it is the plan of a ticket to split; the rest is in the session. */
const LONGEST = 12_000

/** The plan a session wrote in its last message, "" without one. */
export function writtenPlan(answer: string): string {
  const found = [...answer.matchAll(/<plan>\s*(.*?)\s*<\/plan>/gis)].at(-1)
  return trim(found?.[1] ?? "")
}

/** The plan a report proposes: all that follows its heading, blank lines included. */
export function proposedPlan(report: string): string {
  const said = lines(report)
  const headings = every("plan-heading")
  const at = said.findIndex((line) => headings.includes(trim(line)))
  return at < 0 ? "" : trim(said.slice(at + 1).join("\n"))
}

/** A plan proposed on a ticket, and what was answered since. */
export interface PendingPlan {
  plan: string
  answer: string
}

/** Whether the answer is a yes; what follows it (« oui, mais sans la migration ») goes with the plan. */
export function isApproved({ answer }: PendingPlan): boolean {
  const [first, ...rest] = lines(answer)
    .map((line) => trim(line))
    .filter(Boolean)
  if (first === undefined) return false
  // Typed, it opens on its yes. Clicked in the console, it opens on the question.
  return decide(first) === "yes" || rest.some((line) => every("relayed-yes").includes(line))
}

/**
 * The plan a ticket waits on, if its last report proposed one: a plan followed by another
 * report waits on nothing. The answer is the last thing a person said under it.
 */
export function pendingPlan(comments: readonly Spoken[], me = ""): PendingPlan | null {
  const at = comments.findLastIndex(({ text }) => isReport(text))
  const plan = proposedPlan(comments[at]?.text ?? "")
  if (!plan) return null
  const answer = comments.slice(at + 1).findLast((comment) => !isOurs(comment, me) && !isReport(comment.text))
  return { plan, answer: answer ? relayedWords(answer.text) : "" }
}

/** Whether a run has already reported here: a project's rule ticks the box on a first run only. */
export function hasReported(comments: readonly Pick<Spoken, "text">[]): boolean {
  return comments.some(({ text }) => isReport(text))
}

/** A plan short enough for a comment, cut at a line. */
export function clippedPlan(plan: string): string {
  const whole = trim(plan)
  if (length(whole) <= LONGEST) return whole
  const kept = head(whole, LONGEST)
  const end = kept.lastIndexOf("\n")
  return `${trimEnd(end < 0 ? kept : kept.slice(0, end))}\n…`
}

const amend = (plan: string): string => `\
A plan was proposed already, and its author answered it — their answer is in \
the discussion above. Propose the plan again, amended as they asked. The plan \
they answered:

${plan}

`

/** What a planning session is told, last in its prompt: the first plan, or the one answered, amended. */
export function proposePlan(amending = ""): string {
  return `\
# Plan first — this session plans, it does not write

The ticket is ticked « Plan d'abord »: before any code is written, its author \
wants to read and approve how it will be done. You run in plan mode — you can \
read the repository, search it and run commands that change nothing; every \
edit is refused. Do not try to write, commit, or leave plan mode (no \
ExitPlanMode): the answer comes later, from a person, after this session.

Read what you need, then write your plan in your last message, between \
\`<plan>\` and \`</plan>\`, in Markdown, short enough to read on a phone:

- **Steps** — what you will do, in order;
- **Files** — the files you will create or change;
- **Risks** — what may break, and what you are unsure of;
- **Cost** — your estimate of the session that carries it out: its size \
(S, M, L), and whether it should rather be split.

${trim(amending) ? amend(trim(amending)) : ""}After the plan, end with \`RESULT: blocked — <the plan, in one sentence>\`. \
Do not write the question fields yourself: the runner asks whether to go ahead. \
Only if the ticket is too unclear to plan at all, write no plan and ask your \
question instead, with the fields below.
`
}

/** What the session that carries out an approved plan is told. */
export function approvedPlan({ plan, answer }: PendingPlan): string {
  return `\
# The plan you carry out

This ticket was planned first, and its author approved the plan below \
(“${head(flat(answer), 200)}”). Carry it out: it is what was agreed, so follow it, and say in \
your report where you had to leave it and why.

${trim(plan)}
`
}
