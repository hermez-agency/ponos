/** The messages a session under way is sent, each filled with what it is about — `prompt.py`. */

import { trim } from "@ponos/core"

import type { CiSaid, Reading } from "../review.ts"
import { fill, language } from "./fill.ts"
import {
  CARRY_ON,
  FORK,
  FORK_MESSAGE,
  FORK_SILENT,
  LOCAL_CI,
  REVIEW,
  REVIEW_FIX,
  WRITE_UP,
  WRITE_UP_CODE,
  WRITE_UP_DOCUMENT,
} from "./turns.ts"

/** The credit is back: the ticket's own session is restarted. */
export function carryOn(instruction = ""): string {
  return fill(CARRY_ON, { language: language(instruction) })
}

/** What a session started from one step of an earlier one opens on. */
export function forkPrompt(message = "", instruction = ""): string {
  const said = trim(message) ? fill(FORK_MESSAGE, { message: trim(message) }) : FORK_SILENT
  return fill(FORK, { message: said, language: language(instruction) })
}

/** `answerIn` is where its `ANSWER.md` goes, "" when the report is the session's own answer. */
export function writeUp(answerIn = "", instruction = ""): string {
  const what = answerIn ? fill(WRITE_UP_DOCUMENT, { path: answerIn }) : WRITE_UP_CODE
  return fill(WRITE_UP, { what, language: language(instruction) })
}

export interface RedCi {
  command: string
  output: string
  attempt: number
  attempts: number
}

/** A red local CI, handed back to the session that wrote the code. */
export function redCi({ command, output, attempt, attempts }: RedCi, instruction = ""): string {
  return fill(LOCAL_CI, {
    command,
    output: trim(output) || "(no output)",
    attempt,
    attempts,
    language: language(instruction),
  })
}

/** The end of the CI's output a reader is shown, where the verdict of each step is said. */
const CI_LINES = 60
const CI_CHARACTERS = 6_000

/** What the reader is told of the local CI: its command, verdict and end, or why none ran. */
export function ciTold(ci: CiSaid): string {
  if (!ci.ran) {
    return (
      `It was not run: ${ci.why || "the runner did not run it"}. The runner has tested nothing on this branch: do not ` +
      "take any test or check as having passed."
    )
  }
  const took = `${ci.seconds.toFixed(0)}s)`
  const verdict = ci.ok
    ? `**green** (exit 0, ${took}`
    : ci.timedOut
      ? `**red**: stopped before its end, out of time (${took}`
      : `**red** (exit ${ci.code}, ${took}`
  const tail = trim(ci.tail).split("\n").slice(-CI_LINES).join("\n").slice(-CI_CHARACTERS)
  return (
    `Run on the branch of the diff above, with \`${ci.command}\`: ${verdict}. ` +
    `The end of its output:\n\n\`\`\`\n${tail || "(no output)"}\n\`\`\`\n\n` +
    "A green run says the checks it holds pass, not that the ticket is met nor that " +
    "a test it asks for was written."
  )
}

/** The self-review's prompt: the ticket, the project's instructions, the diff and what ran. */
export function reviewPrompt(ticket: { title: string; body: string }, reading: Reading): string {
  const { captures } = reading
  return fill(REVIEW, {
    title: trim(ticket.title),
    body: trim(ticket.body) || "(no description)",
    instructions: trim(reading.instructions) || "(none: the repository has no AGENTS.md or CLAUDE.md)",
    base: reading.base,
    diff: trim(reading.diff),
    cut: reading.cut ? "\nThe diff was cut there, being too long: read the rest in the worktree.\n" : "",
    most: reading.most,
    ci: ciTold(reading.ci),
    captures:
      captures.length > 0
        ? "Taken by the session; open one with Read if it helps and you are allowed to.\n\n" +
          captures.map((capture) => `- ${capture}`).join("\n")
        : "The session saved none.",
  })
}

/** The review's blocking points, handed back to the ticket's session. */
export function reviewFix(points: readonly string[], instruction = ""): string {
  return fill(REVIEW_FIX, {
    points: points.map((point, index) => `${index + 1}. ${point}`).join("\n"),
    language: language(instruction),
  })
}
