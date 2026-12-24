/**
 * What kind of work a ticket is, decided before any of it is done — `kinds.py`.
 *
 * A ticket has a **type**, and there are five, told apart by the road they take
 * rather than by what they are about:
 *
 * - `code` — a repository, a branch, a pull request;
 * - `writing` — no repository, the answer is written into the page;
 * - `external` — the work is done somewhere else: in the browser, in a DNS zone. It
 *   stops at the first doubt, and its answer is the log of what it did;
 * - `publication` — something public and irreversible, only sent once somebody has
 *   moved it to *Validated*;
 * - `diagnostic` — a symptom investigated, read only, down to its cause and the
 *   tickets that fix it.
 *
 * An empty column is a request: a short session on the lightest model reads the
 * ticket and answers in JSON. What is done with that answer is decided here, in code,
 * rather than left to the model: **a doubt is never settled by running the ticket.**
 * A guess that is not sure enough, or that hesitated between a harmless type and one
 * of the two that act on the world, blocks the ticket with the question.
 *
 * One doubt is the exception: **between code and anything else, the ticket is not
 * code.** An audit, a deployment, a setting changed in production read like code
 * because they are about code, and run as code they come back blocked for want of a
 * commit nobody asked for. See `settleKind`.
 *
 * A type can still be wrong, and the session that runs the ticket is the first to
 * see it: one given no repository, on a project that has one, may end on a
 * `KIND: code` line (`claimedKind`), and the ticket is run again as code, once.
 */

import { type Kind, KINDS } from "./board.ts"
import { similarity } from "./similarity.ts"
import { SUBTYPE_CHOICES, SUBTYPES } from "./subtypes.ts"
import { flat, lines, said, trim, trimStart, unaccented, WORD, words } from "./text.ts"

/**
 * How sure a classification says it is, from the least to the most. Three words
 * rather than a number: a model asked for a probability invents a precision it does
 * not have.
 */
export const CONFIDENCES = ["low", "medium", "high"] as const
export type Confidence = (typeof CONFIDENCES)[number]

/**
 * From the least guarded road to the most: a publication waits for a human before
 * anything goes out, an external action stops at its first doubt, and a diagnostic
 * changes nothing anywhere.
 */
const PRUDENCE: readonly Kind[] = ["writing", "diagnostic", "code", "external", "publication"]

/** The two that act on the world rather than on a branch or a page. */
export const RISKY_KINDS: readonly Kind[] = ["external", "publication"]

/**
 * None of these is worked in a repository, whatever the project holds: what they
 * produce does not go into one — nor does it ever ask for a commit.
 */
export const KINDS_WITHOUT_REPOSITORY: readonly Kind[] = ["writing", "external", "publication", "diagnostic"]

/**
 * The line of a mission that lets a ticket of another type deliver files by pull
 * request all the same. Written by a person, in the ticket or in its schedule.
 */
const DELIVER_LINE = /^[\s>*_`-]*deliver[\s*_`]*:[\s*_`]*pull[\s_-]?request[\s*_`.]*$/im

/**
 * How close a word typed in an answer must be to a type's name to be read as it:
 * “readction” is Rédaction, “action” alone is not. A name of four letters or fewer is
 * spelled right or not at all — “mode” is not Code.
 */
const CLOSE = 0.85

/**
 * How long the classifying session may take, in minutes: past two, it misunderstood
 * the question.
 */
export const CLASSIFY_TIMEOUT_MINUTES = 2

/** What the classifying session answered. */
export interface KindGuess {
  kind: Kind | ""
  reason: string
  confidence: Confidence | ""
  alternative: Kind | ""
  /** The type it was not run as, when `settleKind` chose between code and another. */
  settled: Kind | ""
}

export const NO_KIND: Readonly<KindGuess> = {
  kind: "",
  reason: "",
  confidence: "",
  alternative: "",
  settled: "",
}

function word(value: unknown): string {
  return trim(said(value)).toLowerCase()
}

function asKind(value: string): Kind | "" {
  return KINDS.find((kind) => kind === value) ?? ""
}

function asConfidence(value: string): Confidence | undefined {
  return CONFIDENCES.find((confidence) => confidence === value)
}

/** What the classifying session is asked. */
export function kindPrompt(
  title: string,
  body: string,
  { project, repository, comments = [] }: { project: string; repository: boolean; comments?: readonly string[] },
): string {
  let where = "The ticket belongs to no project, so there is no repository to change."
  if (project && repository) {
    where = `The ticket belongs to the ${project} project, which has a code repository.`
  } else if (project) {
    where =
      `The ticket belongs to the ${project} project, which has no code ` +
      "repository: it cannot be a code ticket."
  }
  // What was said since: a blocked ticket is answered in a comment, and “it's a
  // publication” is exactly the sort of thing it is answered with.
  const discussion =
    comments.length > 0
      ? `\n# What was said on the ticket, oldest first\n\n${comments.map((line) => `- ${line}`).join("\n")}\n`
      : ""
  return `\
Below is a ticket that a runner is about to carry out on its own. Before it does, say what kind of ticket it is. Do not do the ticket, and do not open anything: read it and classify it.

The five types are told apart by how the work is carried out, not by its subject:

- "code": the deliverable is a change in a code repository — a branch and a pull request. Documentation that lives in the repository is code too. Only a ticket that asks for files of the repository to change is code.
- "writing": there is no repository to change; the deliverable is a text written back into the ticket — an answer, a draft, a piece of research. An audit, a review, a check or a verification is writing, even of a codebase, when what it asks for is a report and not a fix — "do not code" says so.
- "external": the work is done outside, by acting on something: in a browser, in a DNS zone, in the settings of a third-party service, in a hosting dashboard, in the board itself. No repository. Deploying or redeploying, setting an environment variable or a setting in production, pointing a domain, creating tickets out of an audit: external.
- "publication": something goes out in public and cannot be taken back — a post on a social network, an email or a message sent to people.
- "diagnostic": something does not work and nobody knows why yet — "X is broken", "why does Y" — and the ticket asks to find the cause, not to fix it: an investigation, read only, that ends with the cause and the tickets that would fix it. A ticket that already says what to change is code.

When two types fit, choose the more careful one: publication before external, external before writing. A ticket that asks to draft a post AND to publish it is a publication; one that only asks for the draft is writing. Between code and another type, choose the other one: a ticket is code only when its deliverable is a commit.

${where}

# The ticket — ${trim(title) || "(untitled)"}

${trim(body) || "(no description: everything is in the title)"}
${discussion}
# Your answer

Answer with one JSON object and nothing else — no preamble, no code fence:

{"type": "code|writing|external|publication|diagnostic", "reason": "one sentence, in the language the ticket is written in", "confidence": "low|medium|high", "alternative": "the other type you hesitated with, or an empty string", "subtype": "${SUBTYPES.join("|")}, or an empty string when the type is not code", "subtype_confidence": "low|medium|high"}

A code ticket also has a sub-type, which says what kind of change it is:

${SUBTYPE_CHOICES}
`
}

/**
 * The last JSON object of an answer rather than the whole of it: a session that
 * ignores “and nothing else” wraps its JSON in a sentence or a fence far more often
 * than it gets the JSON itself wrong. Null when there is none.
 */
export function lastObject(answer: string | null | undefined): Record<string, unknown> | null {
  for (const [found] of Array.from((answer ?? "").matchAll(/\{[^{}]*\}/g)).toReversed()) {
    try {
      return JSON.parse(found) as Record<string, unknown>
    } catch {
      continue
    }
  }
  return null
}

/** The guess, out of whatever the session said; what is none of the types is no type. */
export function parseKind(answer: string | null | undefined): KindGuess {
  const raw = lastObject(answer)
  if (!raw) return { ...NO_KIND }
  const kind = word(raw["type"])
  const alternative = word(raw["alternative"])
  return {
    kind: asKind(kind),
    reason: flat(said(raw["reason"])),
    confidence: asConfidence(word(raw["confidence"])) ?? "low",
    alternative: alternative === kind ? "" : asKind(alternative),
    settled: "",
  }
}

/** The line a session that was not given a repository ends on when the ticket asks for one. */
const CLAIM = /^KIND\s*:\s*(.*)$/i

/**
 * The type a session's answer says the ticket really is — "code", or "". Read from
 * the end: a session explaining itself may well quote the line earlier on. Only code,
 * the one type a session cannot do the work of from where it is.
 */
export function claimedKind(answer: string | null | undefined): "code" | "" {
  for (const line of lines(answer ?? "").toReversed()) {
    const matched = CLAIM.exec(trim(trimStart(trim(trim(line), "*_`"), "-#> "), "*_` "))
    if (matched) return word(trim(matched[1] ?? "", "*_`. ")) === "code" ? "code" : ""
  }
  return ""
}

function risky(kind: Kind | ""): boolean {
  return kind !== "" && RISKY_KINDS.includes(kind)
}

/**
 * Why this guess must not be acted on, or "" when it may.
 *
 * `unknown` — no type came out of it at all. `unsure` — it said so itself, under the
 * confidence the configuration asks for. `hesitant` — it hesitated between two types
 * and one of them acts on the world: a ticket run as a text that was a publication is
 * a post nobody read before it went out.
 */
export function kindDoubt(guess: KindGuess, least = "medium"): "" | "unknown" | "unsure" | "hesitant" {
  if (!guess.kind) return "unknown"
  if (guess.settled) return ""
  const floor = asConfidence(least) ?? "medium"
  if (CONFIDENCES.indexOf(guess.confidence || "low") < CONFIDENCES.indexOf(floor)) return "unsure"
  return guess.alternative && (risky(guess.kind) || risky(guess.alternative)) ? "hesitant" : ""
}

/**
 * The guess, with a doubt between code and another type settled for the other — the
 * one that does not ask for a commit. Whatever the confidence, since “not sure,
 * perhaps code” is the same doubt said less firmly.
 */
export function settleKind(guess: KindGuess): KindGuess {
  const between = [guess.kind, guess.alternative]
  const other = between.find((kind) => kind !== "" && KINDS_WITHOUT_REPOSITORY.includes(kind))
  if (!between.includes("code") || !other) return guess
  return { ...guess, kind: other, alternative: "", settled: "code" }
}

/** The more careful of these types, "" for none. */
export function prudentKind(...kinds: string[]): Kind | "" {
  return PRUDENCE.findLast((kind) => kinds.includes(kind)) ?? ""
}

/**
 * The one type an answer names, by any of its spellings — "" for none or two. The
 * question of a type is answered from a phone more often than not: each spelling is
 * looked for among as many words of the answer as it has, a typo apart; an answer
 * that names two types has not chosen, and names none.
 */
export function namedKind(answer: string, names: Partial<Record<Kind, readonly string[]>>): Kind | "" {
  const typed = words(folded(answer))
  const found = KINDS.filter((kind) =>
    (names[kind] ?? []).some((spelling) => among(words(folded(spelling)), typed)),
  )
  return found.length === 1 ? (found[0] ?? "") : ""
}

function among(name: readonly string[], typed: readonly string[]): boolean {
  if (name.length === 0) return false
  const wanted = name.join(" ")
  return typed.some((_, start) => {
    if (start + name.length > typed.length) return false
    const heard = typed.slice(start, start + name.length).join(" ")
    return heard === wanted || (Array.from(wanted).length > 4 && similarity(heard, wanted) >= CLOSE)
  })
}

/** Lower case, without accents or punctuation: what `namedKind` compares. */
function folded(text: string): string {
  return unaccented(text).toLowerCase().replace(new RegExp(`[^${WORD}]+`, "gu"), " ")
}

/**
 * The project as this type of ticket works in it: with its repository or not. The
 * project still gives the ticket its name and its brief, but only a code ticket is
 * worked in its repository.
 */
export function workedIn<Project extends { path: string | null }>(project: Project, kind: Kind | ""): Project {
  if (kind && KINDS_WITHOUT_REPOSITORY.includes(kind) && project.path !== null) return { ...project, path: null }
  return project
}

/**
 * Whether the session of a ticket of this type may push a branch and open a pull
 * request: a code ticket, one with no type, and any whose mission says so on a line
 * of its own — `deliver: pull_request`.
 */
export function delivers(kind: Kind | "", body: string | null | undefined): boolean {
  return !kind || !KINDS_WITHOUT_REPOSITORY.includes(kind) || DELIVER_LINE.test(body ?? "")
}
