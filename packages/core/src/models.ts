/**
 * Which model a ticket runs on when nobody said — `models.py`.
 *
 * An empty Model is a request: work it out. Not by asking a model, though: a choice
 * that costs a session has to earn back what it spends before it saves anything. A
 * few rules read off the ticket cost nothing, give the same answer twice, and say
 * exactly why:
 *
 * - **the type** gives the starting point, one level per type;
 * - **the sub-type** of a code ticket moves that start;
 * - **the size** moves it: a long request goes up one, and one that only asks to
 *   remove, rename or reword something drops to the lightest level;
 * - **the words** that announce heavy work take it to the heavy level, and to the
 *   heaviest when the request is long as well;
 * - **the priority**: a ticket scored 75 or more never runs on the lightest model.
 *
 * **A run that failed goes up one level, once.** A ticket that failed on the level
 * above too is not a ticket a bigger model will save.
 *
 * A Model somebody wrote is never second-guessed. With one exception, which is the
 * price list: **Fable runs only when a person chose it on the ticket.** A level, an
 * escalation, an agent, a schedule, an `On` prompt, the chat, a review: Opus instead.
 * One function says so, `sessionModel`.
 */

import type { Kind } from "./board.ts"
import { URGENT } from "./priority.ts"
import type { Phrase } from "./said.ts"
import { ascii, trim, trimStart, words as wordsOf, WORD } from "./text.ts"
import type { Values } from "./voice.ts"

/** From the lightest to the heaviest. Which model answers a level is the configuration's to say. */
export const LEVELS = ["light", "standard", "heavy", "heaviest"] as const
export type Level = (typeof LEVELS)[number]

/**
 * The two types that act on the world. Asking little of them is not asking little: a
 * browser driven by the lightest model is a browser that clicks the wrong button.
 */
const RISKY: readonly Kind[] = ["external", "publication"]

/** What heavy work announces itself with, as the beginning of a word, accents read away. */
const HEAVY = [
  "audit",
  "architectur",
  "migrat",
  "migrer",
  "refonte",
  "refactor",
  "debog",
  "debug",
  "multi-depot",
  "multi-repo",
  "securite",
  "security",
  "vulnerab",
  "performance",
  "rewrite",
  "reecri",
  "redesign",
  "investig",
  "diagnost",
]

/** And what a small change does: remove, rename, reword — a label, a text, a typo. */
const LIGHT = [
  "retir",
  "supprim",
  "enlev",
  "renomm",
  "rename",
  "remov",
  "delet",
  "typo",
  "coquille",
  "libelle",
  "label",
  "wording",
  "faute",
  "orthograph",
  "traduction",
  "translat",
  "text",
  "couleur",
  "colou",
  "color",
  "icon",
]

// Where short ends and long begins: a few lines, and more than a page. Measured on
// real tickets, which are written with care: “remove that paragraph” came to 190
// words and six list items once its context and its criteria were in it, a card
// redesign to 460 words and nineteen items — still one pull request.
const SHORT = { words: 120, steps: 5 }
const LONG = { words: 600, steps: 25 }

// A small change says so in its title — “Remove the paragraph…” — whatever its body
// explains around it, as long as the body stays about that long.
const SMALL = { words: 250, steps: 10 }

/** What a Fable nobody chose by hand runs on instead: the heaviest of the others. */
export const INSTEAD_OF_FABLE = "opus"

const STEP = /^\s*(?:[-*+•]|\d+[.)]|\[[ xX]?\])\s+\S/gm

/** Which model answers each level, and where each type starts. */
export interface Grid {
  models: Partial<Record<Level, string>>
  starts: Partial<Record<Kind, Level | (string & {})>>
  /** How many levels each sub-type of a code ticket moves its start. */
  shifts: Partial<Record<string, number>>
}

/**
 * The model of a level — or of the nearest one that names one. Downwards first: a
 * level left empty is a level somebody would rather not pay for.
 */
export function modelOf(grid: Grid, level: Level): string {
  const index = LEVELS.indexOf(level)
  const nearest = [...LEVELS.slice(0, index + 1).toReversed(), ...LEVELS.slice(index + 1)]
  for (const other of nearest) {
    const model = grid.models[other]
    if (model) return model
  }
  return ""
}

function startOf(grid: Grid, kind: Kind): number {
  const index = LEVELS.findIndex((level) => level === (grid.starts[kind] ?? "standard"))
  return index < 0 ? 1 : index
}

/** The level a model answers, the highest when it answers several; -1 for none. */
function levelOf(grid: Grid, model: string): number {
  return model ? LEVELS.findLastIndex((level) => modelOf(grid, level) === model) : -1
}

/** The last run of the same ticket whose model was chosen here. */
export interface EarlierRun {
  model: string
  status?: string
  escalated?: boolean
}

/** Why a model was chosen: a phrase of `said.ts` and what fills it. */
export type Signal = readonly [Phrase, Values]

export interface ModelChoice {
  model: string
  level: Level
  signals: Signal[]
  escalated: boolean
}

/** Is this Fable — `fable`, `claude-fable-5-1`, an OpenRouter slug of it? */
export function isFable(model: string): boolean {
  return model.toLowerCase().includes("fable")
}

/** The model a session is given when no person chose it: Fable is Opus. */
export function allowedModel(model: string): string {
  return isFable(model) ? INSTEAD_OF_FABLE : model
}

/**
 * The model of a session: the first one named, Fable only if `byHand` is it — the
 * Model of a ticket as a person wrote it. `others` are what answers when it is empty:
 * never a Fable, whoever put it there.
 */
export function sessionModel(byHand: string, ...others: string[]): string {
  return byHand || allowedModel(others.find(Boolean) ?? "")
}

/** The families Claude Code names, whichever way the model is spelled. */
export const MODEL_FAMILIES = ["opus", "sonnet", "haiku", "fable"] as const

/**
 * A model as the console says it, `provider/model`: claude/opus, deepseek/r1. The
 * version stays out, so that a new one does not start its history over; a spelling
 * nobody here knows is kept as it was written: an honest `gpt-9` beats a provider
 * guessed. An OpenRouter slug already has that shape and is left alone.
 */
export function modelLabel(model: string): string {
  const text = trim(model).replace(/\[[^\]]*\]$/, "")
  const lowered = text.toLowerCase()
  if (!lowered) return ""
  if (lowered.includes("/")) return text
  for (const family of MODEL_FAMILIES) {
    if (new RegExp(`(?<![a-z])${family}(?![a-z])`).test(lowered)) return `claude/${family}`
  }
  if (lowered.startsWith("deepseek")) {
    const name = trimStart(lowered.slice("deepseek".length), "-_ ")
    if (name === "reasoner" || /^r1(?![a-z0-9])/.test(name)) return "deepseek/r1"
    if (name === "chat" || /^v3(?![a-z0-9])/.test(name)) return "deepseek/v3"
    return name ? `deepseek/${name}` : text
  }
  return text
}

/**
 * The model a session ran on, version included: « Opus 5.6 », « Haiku 3.5 ». Read off
 * the identifier the session announced, in either order Anthropic has written it; the
 * date of a snapshot is no version. What names no version is said as `modelLabel`
 * says it.
 */
export function modelVersionLabel(model: string): string {
  const short = modelLabel(model)
  const family = MODEL_FAMILIES.find((one) => short === `claude/${one}`)
  if (!family) return short
  const number = String.raw`(\d{1,2})(?!\d)`
  const numbers = new RegExp(
    `${family}-${number}(?:[-.]${number})?|(?<!\\d)${number}(?:[-.]${number})?-${family}`,
  ).exec(model.toLowerCase())
  if (!numbers) return short
  const version = numbers.slice(1).filter(Boolean).join(".")
  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${version}`
}

function fold(text: string): string {
  return ascii(text).toLowerCase()
}

/** Which of these stems begin a word of the text, in the order listed. */
function found(stems: readonly string[], text: string): string[] {
  return stems.filter((stem) => new RegExp(`(?<![a-z])${stem}`).test(text))
}

/** The word a stem was found as, accents and all, for the reason to quote it. */
function quoted(text: string, stems: readonly string[]): string {
  const all = text.toLowerCase().match(new RegExp(`[${WORD}-]+`, "gu")) ?? []
  return stems.map((stem) => all.find((one) => fold(one).startsWith(stem)) ?? stem).join(", ")
}

/**
 * The model this ticket runs on — see the module's docstring for the rules. `kind` is
 * the ticket's type, empty for a board without one: it then starts where its project
 * puts it, a repository's level or a text's. `subtype` is read on a code ticket only.
 */
export function chooseModel(
  title: string,
  body: string,
  given: {
    kind: Kind | ""
    code: boolean
    grid: Grid
    priority?: number | null
    earlier?: EarlierRun | null
    escalate?: boolean
    subtype?: string
  },
): ModelChoice {
  const { kind, code, grid, priority = null, earlier = null, escalate = true, subtype = "" } = given
  if (earlier?.model && (earlier.escalated || earlier.status === "waiting")) {
    // Already climbed once: it stays there. Stopped by the quota: the session is
    // carried on, and it carries on with the model it began on.
    const kept = LEVELS[levelOf(grid, earlier.model)] ?? "standard"
    const key = earlier.escalated ? "model-kept" : "model-resumed"
    const signals: Signal[] = [[key, { model: earlier.model }]]
    return { model: earlier.model, level: kept, signals, escalated: earlier.escalated ?? false }
  }

  const text = fold(`${title}\n${body}`)
  const size = { words: wordsOf(text).length, steps: (body.match(STEP) ?? []).length }
  const within = (limit: typeof SHORT) => size.words <= limit.words && size.steps <= limit.steps
  const heavy = found(HEAVY, text)
  // The title first: it is where the request says what it is, while the body mentions
  // a text or a label about any change at all.
  const titled = found(LIGHT, fold(title))
  const light = titled.length > 0 ? titled : found(LIGHT, text)
  const started = kind || (code ? "code" : "writing")
  let level = startOf(grid, started)
  const signals: Signal[] = [["model-type", { kind: started }]]
  const moved = started === "code" ? (grid.shifts[subtype] ?? 0) : 0
  if (moved) {
    level = Math.min(Math.max(level + moved, 0), LEVELS.length - 1)
    signals.push([moved < 0 ? "model-subtype-lower" : "model-subtype-higher", { subtype }])
  }

  const short = within(SHORT)
  const long = size.words >= LONG.words || size.steps >= LONG.steps
  const small = (short && light.length > 0) || (titled.length > 0 && within(SMALL))
  const counted: Signal = ["model-long", { count: size.words, steps: size.steps }]
  if (heavy.length > 0) {
    level = long && heavy.length >= 2 ? 3 : Math.max(level, 2)
    signals.push(["model-heavy", { words: quoted(`${title} ${body}`, heavy.slice(0, 3)) }])
    if (long) signals.push(counted)
  } else if (long) {
    level = Math.min(Math.max(level, 1) + 1, 3)
    signals.push(counted)
  } else if (small && !RISKY.includes(started) && level <= 1) {
    level = 0
    signals.push(["model-small", { words: quoted(`${title} ${body}`, light.slice(0, 2)) }])
  } else if (short) {
    signals.push(["model-short", {}])
  } else {
    level = Math.max(level, 1)
    signals.push(["model-ordinary", {}])
  }

  if (priority !== null && priority >= URGENT && level === 0) {
    level = 1
    signals.push(["model-urgent", { priority }])
  }

  let escalated = false
  if (escalate && earlier?.model && earlier.status === "failed") {
    const before = levelOf(grid, earlier.model)
    // Only when that is a step up from where the rules put it: a ticket the rules
    // already send higher has nothing to climb.
    if (before >= 0 && level <= before && before < LEVELS.length - 1) {
      level = before + 1
      escalated = modelOf(grid, LEVELS[level] ?? "heaviest") !== earlier.model
      if (escalated) signals.push(["model-escalated", { model: earlier.model }])
    }
  }

  const answered = LEVELS[level] ?? "standard"
  return { model: modelOf(grid, answered), level: answered, signals, escalated }
}
