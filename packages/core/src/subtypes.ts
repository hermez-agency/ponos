/**
 * What kind of change a code ticket is: a bug, a feature, some upkeep — `subtypes.py`.
 *
 * The type says the road a ticket takes (`kinds.ts`); a code ticket's **sub-type**
 * says what is done once it is on it. One table says, for each of them, everything
 * the rest of the runner needs: the **option** the board writes it as and the words
 * it is known by, its **colour** and its **icon** (which only the command line
 * prints), the **prefix** of its commit and its pull request, its **section** of the
 * CHANGELOG, and how it moves the **level of the model** a code ticket starts at. A
 * new sub-type is a line in that table and nothing else.
 *
 * **An empty column is a request**, answered in two ways, the cheap one first: a
 * title whose prefix says it (`[Bug] …`), then a short session. A doubt is not a
 * question here: the wrong sub-type costs a word in a commit, so in doubt the ticket
 * is an `improvement`, and its report says the runner was not sure. A value somebody
 * wrote is never rewritten.
 */

import { type Confidence, CONFIDENCES, lastObject } from "./kinds.ts"
import { ascii, flat, said, trim } from "./text.ts"

/** How a sub-type moves the level a code ticket starts at — see `models.ts`. */
export const SHIFTS = { lower: -1, same: 0, higher: 1 } as const
export type Shift = keyof typeof SHIFTS

interface Definition {
  /** The board's option. */
  option: string
  /**
   * The console's word, in every language: it is the developers' — the word of the
   * tickets, the pull requests and the commits. Translated, it reads wrong and
   * matches none of them.
   */
  label: string
  icon: string
  /** The select's colour, and the card's. */
  colour: string
  /** `fix`, `feat`… — the conventional commits prefix. */
  commit: string
  /** The CHANGELOG section, "" for none at all. */
  changelog: string
  shift: Shift
  /** What else it is recognised by: the prefixes the titles were written with. */
  words: readonly string[]
  /** What it is, as the classifying session is told. */
  meaning: string
  /** What the session is told of it, on top of the prefix and the section. */
  rule?: string
}

const TABLE = {
  bug: {
    option: "Bug",
    label: "Bug",
    icon: "🐞",
    colour: "red",
    commit: "fix",
    changelog: "Fixed",
    shift: "same",
    words: ["fix", "bugfix", "hotfix", "bogue"],
    meaning: "something does not work as it should",
    rule: "Before you fix it, write a test that reproduces the bug and fails on the code as it is; then fix it, and the test passes. If the repository has no tests at all, say in your report how you reproduced it.",
  },
  feature: {
    option: "Feature",
    label: "Feature",
    icon: "✨",
    colour: "green",
    commit: "feat",
    changelog: "Added",
    shift: "same",
    words: ["feat", "nouveaute", "fonctionnalite"],
    meaning: "a capability that did not exist",
  },
  improvement: {
    option: "Amélioration",
    label: "Improvement",
    icon: "⬆️",
    colour: "blue",
    commit: "feat",
    changelog: "Changed",
    shift: "same",
    words: ["enhancement", "evolution"],
    meaning: "making better what exists: UX, UI, wording, ergonomics",
  },
  chore: {
    option: "Chore",
    label: "Chore",
    icon: "🧹",
    colour: "gray",
    commit: "chore",
    changelog: "",
    shift: "lower",
    words: ["ops", "maintenance", "deps", "ci"],
    meaning: "upkeep: dependencies, CI, configuration, tooling, cleaning up",
    rule: "No CHANGELOG entry, unless the CHANGELOG has a Maintenance section: then it goes there.",
  },
  refactor: {
    option: "Refactor",
    label: "Refactor",
    icon: "♻️",
    colour: "purple",
    commit: "refactor",
    changelog: "Changed",
    shift: "same",
    words: ["refacto", "refactoring", "refonte"],
    meaning: "restructuring the code without changing what it does",
    rule: "The behaviour does not change: the tests that pass before pass after. A CHANGELOG entry under Changed only if somebody using it can tell.",
  },
  perf: {
    option: "Perf",
    label: "Perf",
    icon: "⚡",
    colour: "yellow",
    commit: "perf",
    changelog: "Changed",
    shift: "same",
    words: ["performance", "perfs", "optim", "optimisation", "optimization"],
    meaning: "making it faster or lighter",
    rule: "Measure before and after, and give both figures in the report.",
  },
  docs: {
    option: "Docs",
    label: "Docs",
    icon: "📝",
    colour: "brown",
    commit: "docs",
    changelog: "",
    shift: "lower",
    words: ["doc", "documentation"],
    meaning: "documentation, README, a documentation site",
  },
  security: {
    option: "Sécurité",
    label: "Security",
    icon: "🔒",
    colour: "orange",
    commit: "fix",
    changelog: "Security",
    shift: "higher",
    words: ["secu", "vuln", "vulnerability"],
    meaning: "a security hole, a secret, permissions",
  },
} as const satisfies Record<string, Definition>

export type Subtype = keyof typeof TABLE
export const SUBTYPES = Object.keys(TABLE) as [Subtype, ...Subtype[]]

/**
 * The one taken when nothing better can be said: "make better what exists" is the
 * widest of them, and the least wrong in a CHANGELOG.
 */
export const SUBTYPE_IN_DOUBT = "improvement" satisfies Subtype

/** What the table says of a sub-type, or null for what is none. */
export function subtype(key: string): (Definition & { key: Subtype }) | null {
  return Object.hasOwn(TABLE, key) ? { key: key as Subtype, ...TABLE[key as Subtype] } : null
}

/** What the console is handed of it: it tells them apart by colour alone. */
export function describeSubtype(key: Subtype) {
  const { option, label, colour, commit, changelog } = TABLE[key]
  return { key, option, label, colour, commit, changelog }
}

/** A bracketed word, wherever it is in the title: “Ponos — [Feature] …”. */
const TAG = /\[\s*([^[\]]{1,30}?)\s*\]/g

/** A title that already says it the conventional way. */
const CONVENTIONAL = /^\s*[a-z]+(\([^)]*\))?!?:\s/

function fold(text: string): string {
  return flat(ascii(text).toLowerCase())
}

/** The sub-type a board option — or any of its spellings — means, or "". */
export function subtypeOf(value: unknown): Subtype | "" {
  const wanted = fold(said(value))
  if (!wanted) return ""
  const known = (key: Subtype) => [key, TABLE[key].option, TABLE[key].label, ...TABLE[key].words]
  return SUBTYPES.find((key) => known(key).some((name) => fold(name) === wanted)) ?? ""
}

/**
 * The sub-type a title's bracketed prefix says, or "". The first one that is a
 * sub-type: `[UX] [Bug]` is a bug about the UX.
 */
export function subtypeFromPrefix(title: string | null | undefined): Subtype | "" {
  for (const [, word] of (title ?? "").matchAll(TAG)) {
    const found = subtypeOf(word)
    if (found) return found
  }
  return ""
}

/**
 * A pull request's title: the conventional prefix, then the title without its tag —
 * `fix:` already says `[Bug]`; a domain tag stays. A title that already starts the
 * conventional way is left as it is.
 */
export function titledBySubtype(key: string, title: string): string {
  const known = subtype(key)
  if (!known || CONVENTIONAL.test(title)) return title
  let kept = title
  for (const match of title.matchAll(TAG)) {
    if (subtypeOf(match[1]) !== known.key) continue
    kept = trim(title.slice(0, match.index) + title.slice(match.index + match[0].length))
    kept = kept.replace(/\s{2,}/g, " ")
    break
  }
  return `${known.commit}: ${kept}`
}

/** What a session is told about the change it makes, or "" with no sub-type. */
export function subtypeSection(key: string): string {
  const known = subtype(key)
  if (!known) return ""
  const where = known.changelog ? `under **${known.changelog}**` : "nowhere: no entry"
  const told = [
    `# Kind of change — ${known.label}`,
    "",
    `This ticket is a ${known.label.toLowerCase()} (${known.key}).`,
    "",
    `- The title of your commit starts with \`${known.commit}: \` (conventional ` +
      "commits), and so will the pull request opened from it.",
    `- If the repository keeps a CHANGELOG, the entry goes ${where}.`,
  ]
  if (known.rule) told.push(`- ${known.rule}`)
  return `${told.join("\n")}\n`
}

/** The question the classifier is asked, after the type — see `kinds.ts`. */
export const SUBTYPE_CHOICES = SUBTYPES.map((key) => `- "${key}": ${TABLE[key].meaning}`).join("\n")

/** What a session of its own is asked, on a ticket whose type somebody already wrote. */
export function subtypePrompt(title: string, body: string): string {
  return `\
Below is a code ticket that a runner is about to carry out on its own. Before it does, say what kind of change it is. Do not do the ticket, and do not open anything: read it and classify it.

${SUBTYPE_CHOICES}

# The ticket — ${trim(title) || "(untitled)"}

${trim(body) || "(no description: everything is in the title)"}

# Your answer

Answer with one JSON object and nothing else — no preamble, no code fence:

{"subtype": "${SUBTYPES.join("|")}", "reason": "one sentence, in the language the ticket is written in", "confidence": "low|medium|high"}
`
}

export interface SubtypeGuess {
  subtype: Subtype | ""
  reason: string
  confidence: Confidence | ""
}

/** The sub-type out of what the session said, alone or beside the type. */
export function parseSubtype(answer: string | null | undefined): SubtypeGuess {
  const raw = lastObject(answer)
  if (!raw) return { subtype: "", reason: "", confidence: "" }
  const sure = trim(said(raw["subtype_confidence"]) || said(raw["confidence"])).toLowerCase()
  return {
    subtype: subtypeOf(raw["subtype"]),
    reason: flat(said(raw["subtype_reason"]) || said(raw["reason"])),
    confidence: CONFIDENCES.find((one) => one === sure) ?? "low",
  }
}

/** The sub-type to write, and whether it was a doubt settled as `SUBTYPE_IN_DOUBT`. */
export function settleSubtype(guess: SubtypeGuess, least = "medium"): { subtype: Subtype; doubt: boolean } {
  const floor = Math.max(CONFIDENCES.findIndex((one) => one === least), least === "low" ? 0 : 1)
  if (guess.subtype && CONFIDENCES.indexOf(guess.confidence || "low") >= floor) {
    return { subtype: guess.subtype, doubt: false }
  }
  return { subtype: SUBTYPE_IN_DOUBT, doubt: true }
}

/** How many levels a sub-type moves a code ticket's start: -1, 0 or 1. */
export function subtypeShift(key: string, shifts: Readonly<Record<string, string>> = {}): -1 | 0 | 1 {
  const known = subtype(key)
  if (!known) return 0
  const asked = shifts[key] ?? known.shift
  return SHIFTS[Object.hasOwn(SHIFTS, asked) ? (asked as Shift) : known.shift]
}
