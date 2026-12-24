/**
 * What a session wrote for the runner at the end of its answer, and what a person's reply
 * to its question means — the reading half of `question.py`.
 *
 * Which kind of answer a question wants is worth asking for because of the reply: “2”,
 * « la 2 », “ok” or a sentence all arrive as a comment, read minutes later by a session
 * with no idea what “2” referred to. `readReply` ties it to the option it names, and
 * the run carries the question along with it.
 *
 * The question is kept nowhere but in the comment itself: a report the runner can read back
 * still means something after a restart, on another machine. So `askedIn` reads the layout
 * `Voice.question` writes, and nothing else.
 */

import { Question, undressed } from "./question.ts"
import { flat, lines, trim, trimEnd, WORD } from "./text.ts"
import { isReport, MARKS, openings } from "./voice.ts"

const FIELD = /^(DONE|WHY|CATEGORY|QUESTION|MODE|OPTION|CODE|COMMAND|PROFILE|URL)\s*:\s*(.*)$/i
/** What a session that ended ok hands over, one line each, above its RESULT line. */
const CLOSING = /^(CAVEAT|LESSON|MEMORY)\s*:\s*(.*)$/i

/** Past four it is a report, and the report is in the page. */
export const MOST_CAVEATS = 4
const MOST_MEMORIES = 3

/** How the options sit on their line: “1. Tu fusionnes · 2. Tu m'autorises”. */
const OPTION = /(\d)\.\s+(.+?)(?=\s+·\s+\d\.\s|$)/g

/** The words that name a number and nothing else, for « la deuxième » as much as for “2”. */
const ORDINALS: Readonly<Record<string, number>> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  premier: 1,
  première: 1,
  premiere: 1,
  deuxième: 2,
  deuxieme: 2,
  seconde: 2,
  troisième: 3,
  troisieme: 3,
  quatrième: 4,
  quatrieme: 4,
}

/** Those that also open a sentence: « un » alone is a number, « un détail » is not. */
const CARDINALS: Readonly<Record<string, number>> = {
  un: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
}

/** What may stand in front of the number: « la 2 », “option 2”, “#2”, « n°2 ». */
const BEFORE = String.raw`^(?:(?:la|le|l'|option|choix|choice|number|numéro|numero|n°|#)\s*)?`
const DIGIT = new RegExp(`${BEFORE}(\\d)(?![${WORD}])`, "u")
const NUMERAL = new RegExp(`${BEFORE}([${WORD}]+)`, "u")

/** Yes and no, in both languages and in the shapes people actually type them. */
const YES = [
  "y",
  "yes",
  "yep",
  "yeah",
  "ok",
  "okay",
  "go",
  "sure",
  "do it",
  "ship it",
  "oui",
  "ouais",
  "vas-y",
  "vas y",
  "allez",
  "d'accord",
  "daccord",
  "ça marche",
  "ca marche",
  "👍",
  "✅",
  "👌",
]
const NO = [
  "n",
  "no",
  "nope",
  "nah",
  "stop",
  "cancel",
  "drop it",
  "non",
  "nan",
  "laisse",
  "laisse tomber",
  "annule",
  "👎",
  "❌",
  "🚫",
]

function opens(sentence: string, word: string): boolean {
  return sentence === word || sentence.startsWith(`${word} `) || sentence.startsWith(`${word},`)
}

/**
 * "yes", "no", or "" for anything that is not one of those two. Only the first word is read,
 * and only when it stands alone or opens the sentence: “no idea what you mean” still opens on
 * a no, and the rest of the message travels either way — the verdict never replaces it.
 */
export function decide(text: string): "yes" | "no" | "" {
  const said = flat(text).toLowerCase()
  if (YES.some((word) => opens(said, word))) return "yes"
  return NO.some((word) => opens(said, word)) ? "no" : ""
}

function valueOf(text: string): string {
  return flat(trim(text, "*_` "))
}

const MODE_SPELLINGS: Readonly<Record<string, string>> = {
  "yes-or-no": "yes-no",
  yesno: "yes-no",
  choices: "choice",
}

/**
 * The question a session wrote before its RESULT line, null without a QUESTION. Read from
 * the end: the fields belong to the verdict, and a session explaining itself may well have
 * quoted them earlier.
 */
export function parseQuestion(answer: string | null | undefined): Question | null {
  const found = new Map<string, string>()
  const options: string[] = []
  const commands: string[] = []
  for (const line of lines(answer ?? "").toReversed()) {
    const [, field = "", text = ""] = FIELD.exec(undressed(line)) ?? []
    if (!field) continue
    const [name, value] = [field.toUpperCase(), valueOf(text)]
    if (name === "OPTION") options.unshift(trim(value.replace(/^\d[.)]\s*/, "")))
    else if (name === "COMMAND") commands.unshift(value)
    else if (!found.has(name)) found.set(name, value)
  }
  const given = (name: string) => found.get(name) ?? ""
  if (!given("QUESTION")) return null
  const mode = given("MODE").toLowerCase().replaceAll(/[/ _]/g, "-")
  const done = given("DONE")
  return Question.parse({
    ask: given("QUESTION"),
    mode: (MODE_SPELLINGS[mode] ?? mode) || (options.length > 0 ? "choice" : "free"),
    options,
    done: ["nothing", "rien", "-"].includes(done.toLowerCase()) ? "" : done,
    why: given("WHY"),
    category: trim(given("CATEGORY").toLowerCase(), " .`"),
    code: given("CODE").toLowerCase(),
    commands,
    profile: given("PROFILE"),
    url: trim(given("URL"), "<>"),
  })
}

/**
 * The lines of one kind just above the RESULT line, oldest first. Only that stretch, where
 * the three kinds may be mixed: a session explaining itself may quote one earlier on.
 */
function closing(answer: string, wanted: "CAVEAT" | "LESSON" | "MEMORY"): string[] {
  const all = lines(answer).map(undressed).filter(Boolean)
  if (all.at(-1)?.toUpperCase().startsWith("RESULT")) all.pop()
  const said: string[] = []
  for (const line of all.toReversed()) {
    const [, kind = "", text = ""] = CLOSING.exec(line) ?? []
    if (!kind) break
    if (kind.toUpperCase() === wanted) said.unshift(valueOf(text))
  }
  return said
}

/** What a session that ended ok says it could not check: the last four. */
export function caveatsOf(answer: string): string[] {
  return closing(answer, "CAVEAT").filter(Boolean).slice(-MOST_CAVEATS)
}

/** The durable fact about the project a session that ended ok wrote, or "". */
export function lessonOf(answer: string): string {
  return closing(answer, "LESSON").at(-1) ?? ""
}

/** The facts it proposes to remember, as it wrote them: the first three. */
export function memoriesOf(answer: string, limit = MOST_MEMORIES): string[] {
  return closing(answer, "MEMORY").filter(Boolean).slice(0, limit)
}

/**
 * The question a blocked report asked, read back from its own layout. Only the first
 * paragraph: what comes after a blank line is a note, never the question.
 */
export function askedIn(report: string): Question | null {
  const text = trim(report)
  if (!text.startsWith(MARKS.blocked)) return null
  const said = lines(text.split("\n\n", 1)[0] ?? "")
    .map((line) => trim(line))
    .filter(Boolean)
  const [before = "", last = ""] = said.slice(-2)
  if (said.length < 2) return null
  if (last.startsWith("1. ") && said.length >= 3) {
    const options = Array.from(last.matchAll(OPTION), ([, , option = ""]) => trim(option))
    return Question.parse({ ask: before, mode: "choice", options })
  }
  const tail = openings("yes-or-no")
    .map((spelled) => ` → ${spelled}`)
    .find((one) => last.endsWith(one))
  if (tail) return Question.parse({ ask: trim(last.slice(0, -tail.length)), mode: "yes-no" })
  return Question.parse({ ask: last, mode: "free" })
}

/**
 * The question a page is waiting on: its last report's, if that one asked. A ticket that has
 * reported since is waiting on nothing, and yesterday's list must not turn today's “2” into
 * one of its options.
 */
export function waitingOn(comments: readonly string[]): Question | null {
  const last = comments.findLast((text) => isReport(text))
  return last === undefined ? null : askedIn(last)
}

/** An answer, as the option it names — or as what it says, when it names none. */
export interface Reply {
  kind: "yes" | "no" | "option" | "free"
  text: string
  /** From one; 0 when it names none. */
  option: number
  label: string
}

const bare = (words: string): string => trimEnd(words.toLowerCase(), " .!")

/** The option a reply opens on — “2”, « la 2 », “#2”, « la deuxième » — or 0. */
function numberOf(lowered: string): number {
  const digit = DIGIT.exec(lowered)?.[1]
  if (digit) return Number(digit)
  const [whole = "", word = ""] = NUMERAL.exec(lowered) ?? []
  if (Object.hasOwn(ORDINALS, word)) return ORDINALS[word] ?? 0
  if (!Object.hasOwn(CARDINALS, word)) return 0
  const rest = trim(lowered.slice(whole.length))
  return !rest || /^[,.;:—-]/.test(rest) ? (CARDINALS[word] ?? 0) : 0
}

/**
 * What an answer means, against the question it answers. A number is read only on a choice,
 * and only one that is on the list: “3” to a yes-no question is a sentence somebody meant.
 * An option's own words, typed back, are that option. Everything else is a free answer, and
 * is never replaced by a reading: the reading is said with it.
 */
export function readReply(text: string, question: Question | null = null): Reply {
  const said = flat(text)
  if (question?.mode === "choice") {
    const typed = question.options.findIndex((option) => bare(option) === bare(said)) + 1
    const option = typed || numberOf(bare(said))
    const label = question.options[option - 1]
    if (label !== undefined) return { kind: "option", text: said, option, label }
  }
  return { kind: decide(said) || "free", text: said, option: 0, label: "" }
}

/** The question, as the next session is told it was asked: in English, like the rest of a prompt. */
export function questionTold({ ask, mode, options }: Question): string {
  if (mode === "choice") return `${ask} (options: ${options.map((one, index) => `${index + 1}. ${one}`).join("; ")})`
  return mode === "yes-no" ? `${ask} (yes or no)` : ask
}

/** What an answer was read as, for the next session — or nothing to add. */
export function replyTold({ kind, option, label }: Reply): string {
  if (kind === "option") return `option ${option}, “${label}”`
  return kind === "free" ? "" : kind
}
