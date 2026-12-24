/**
 * What the runner says on a ticket, and the language it says it in — `voice.py`.
 *
 * Two decisions hold it together.
 *
 * - **A language is a setting, and English is what it falls back on.** A locale, a
 *   language written out in full, a capitalised code all read down to one of the two
 *   spoken here, and anything unrecognised is English rather than a failure: a typo
 *   in a language name is not a reason for a ticket to come back unreported. An
 *   empty setting is the runner as it always was — see `Voice.instruction`.
 * - **The first line of a comment is a notification.** A comment reaches the phone
 *   as it stands, cut after two or three lines, so the first line is all there is:
 *   a mark, the verdict as an action, and the figures that place it. One sentence
 *   follows, cut at `BRIEF` characters, then a link if there is one.
 *
 * Nothing the runner writes where you read it is spelled anywhere else than in
 * `said.ts`. What stays English is the journal and the CLI, and what a session is
 * told. And an error is quoted as it came: the sentence around it is translated,
 * the evidence is not.
 */

import type { Question } from "./question.ts"
import { type Language, LANGUAGES, type Phrase, SAID } from "./said.ts"
import { casefold, cents, flat, head, length, lines, round, said, trim, trimEnd, WORD, words } from "./text.ts"

export const DEFAULT_LANGUAGE: Language = "en"

/** What a configuration file may reasonably say for each of them. */
const SPELLINGS: Record<Language, readonly string[]> = {
  en: ["en", "eng", "english", "anglais"],
  fr: ["fr", "fra", "fre", "french", "français", "francais"],
}

/**
 * How long a sentence may be under a verdict: about what a phone shows before it
 * gives up. The prompt asks for one sentence, and this is what happens when it is
 * answered with three.
 */
export const BRIEF = 200

/** What a desktop notification has room for: a title on one line, a body of two. */
const TITLE = 60
const GIST = 120

/**
 * The mark every report opens with, one per verdict. It is read by a person at a
 * glance, and by the runner as the thing that tells its own comment from your
 * answer: see `isReport`.
 */
export const MARKS = {
  review: "✅",
  read: "✅",
  merged: "✅",
  published: "✅",
  prepared: "✅",
  classified: "🏷️",
  chosen: "🧠",
  blocked: "🙋",
  failed: "⚠️",
  waiting: "⏸️",
  requeued: "↩️",
} as const
export type Verdict = keyof typeof MARKS

/** A phrase that is counted: `SAID` holds its plural beside it. */
export type Counted = {
  [Key in Phrase]: `${Key}s` extends Phrase ? Key : never
}[Phrase]

/** What fills the blanks of a phrase. */
export type Values = Record<string, string | number>

/**
 * Was this comment written by a run, rather than by a person? The fallback for when
 * the runner's own identity is not known: the mark a report opens with.
 */
export function isReport(text: unknown): boolean {
  const start = trim(said(text))
  return Object.values(MARKS).some((mark) => start.startsWith(mark))
}

/** The first line of an error, which is the part meant for a human. */
export function firstLine(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  return trim(text) ? (lines(text)[0] ?? "") : ""
}

/**
 * Text without what only a comment can draw: links, addresses, Markdown. A link
 * keeps its words and loses its address; an address on its own goes altogether,
 * since nobody can click it from where it is shown.
 */
function bare(text: unknown): string {
  const plain = said(text)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(new RegExp(`<?(?<![${WORD}])(?:https?://|www\\.)\\S+`, "gu"), "")
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(new RegExp(`(?<![${WORD}*])\\*(\\S(?:.*?\\S)?)\\*(?![${WORD}*])`, "gu"), "$1")
    .replace(new RegExp(`(?<![${WORD}])_(\\S(?:.*?\\S)?)_(?![${WORD}])`, "gu"), "$1")
    .replaceAll("`", "")
  return trim(flat(plain).replace(/\s+([,.)])/g, "$1"), " ·—-:")
}

/** Safe from a desktop that reads a notification's body as markup. */
function escaped(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

/**
 * A ticket's project and its title, without the one repeated in the other. Tickets
 * are often named “Leadz — Fix the form”, which a notification that already names
 * the project would say twice. With no project to compare it to, a short prefix is
 * taken for it.
 */
function projectAndTitle(title: string, project: string): [string, string] {
  const whole = flat(title)
  const found = /^(.+?)\s+[—–-]\s+(.+)/.exec(whole) ?? /^([^:]+?):\s+(.+)/.exec(whole)
  if (found) {
    const [opening, rest] = [trim(found[1] ?? ""), trim(found[2] ?? "")]
    if (project && casefold(opening) === casefold(trim(project))) return [trim(project), rest]
    const short = length(opening) <= 30 && words(opening).length <= 3 && !opening.includes("[")
    if (!project && short) return [opening, rest]
  }
  return [trim(project), whole]
}

const DESKTOP_EVENT: Partial<Record<Verdict, "blocked" | "failed" | "prepared" | "review" | "done">> = {
  blocked: "blocked",
  failed: "failed",
  prepared: "prepared",
  review: "review",
  merged: "done",
  published: "done",
}

function wanted(raw: unknown): string {
  return trim(said(raw)).toLowerCase().replaceAll("_", "-").split("-")[0] ?? ""
}

function spoken(raw: unknown): Language | undefined {
  const asked = wanted(raw)
  return LANGUAGES.find((language) => SPELLINGS[language].includes(asked))
}

/** Does the file name one of the two — rather than something read as English? */
export function knownLanguage(raw: unknown): boolean {
  return spoken(raw) !== undefined
}

/**
 * The language a file asked for, as one of the two this speaks: `fr`, `FR`, `fr-FR`,
 * `french`, `Français` all mean the same thing. Anything else is English.
 */
export function understood(raw: unknown): Language {
  return spoken(raw) ?? DEFAULT_LANGUAGE
}

/** A sentence as each language says it, for what is read back as well as written. */
export function every(key: Phrase): string[] {
  return [...new Set(LANGUAGES.map((language) => SAID[key][language]))]
}

/**
 * How a phrase begins, in every language — what comes before its first blank. For
 * the sentences that are *recognised* as well as written: the board keeps what was
 * said in English the day before `runner.language` turned to French.
 */
export function openings(key: Phrase): string[] {
  return [...new Set(LANGUAGES.map((language) => SAID[key][language].split("{", 1)[0] ?? ""))]
}

/** English says “0 commits”, French « 0 commit »: the plural begins at two in French. */
const SINGULAR: Record<Language, (count: number) => boolean> = {
  en: (count) => count === 1,
  fr: (count) => count < 2,
}

const BLANK = /\{(\w+)(:\.2f)?\}/g

/** A phrase of the table with its blanks filled; throws on one nobody filled. */
function filled(phrase: string, values: Values): string {
  return phrase.replace(BLANK, (_, name: string, money?: string) => {
    const value = values[name]
    if (value === undefined) throw new Error(`nothing for {${name}} in “${phrase}”`)
    return money ? cents(Number(value)) : String(value)
  })
}

/** What a run's worktree says of the branch it found: `git.py` gives the facts. */
export interface BranchFacts {
  reused?: boolean
  branch?: string
  /** How many commits of its own the branch already had. */
  carried?: number
  /** Why it was there: the end of a `branch-…` phrase, "" for one simply left. */
  why?: string
  start?: string
  /** Why it could not be replayed on its base, "" when it was. */
  failure?: string
}

/** One capture joined to a pull request. */
export interface Shot {
  page: string
  side: string
  file: string
}

/**
 * The runner's own words, in the language the configuration asked for.
 *
 * Built from what the file literally says rather than from the language read out of
 * it, because those are two different questions: `fr` and `en` both name a language,
 * while *nothing at all* also says the sessions were never told what to write in.
 */
export class Voice {
  readonly asked: string
  readonly language: Language

  constructor(language: unknown = "") {
    this.asked = trim(said(language))
    this.language = understood(this.asked)
  }

  // -- the sentence itself -------------------------------------------------

  /** One thing the runner has to say, filled in. */
  say(key: Phrase, values: Values = {}): string {
    return filled(SAID[key][this.language], values)
  }

  /** “3 commits”, “1 commit” — the noun's key is its singular. */
  count(number: number, thing: Counted): string {
    const plural = `${thing}s` as Phrase
    return this.say(SINGULAR[this.language](Math.abs(number)) ? thing : plural, { count: number })
  }

  /** How long something took, said the way a person would: never to the tenth of a minute. */
  minutes(seconds: number): string {
    if (seconds < 60) return this.say("under-a-minute")
    return this.count(round(seconds / 60), "minute")
  }

  /** A stretch of hours — a sign-in lost overnight: “7 h 05”. */
  lasted(seconds: number): string {
    if (seconds < 3600) return this.minutes(seconds)
    const all = round(seconds / 60)
    const [hours, rest] = [Math.floor(all / 60), all % 60]
    return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`
  }

  /** A price, with the currency where each language puts it. */
  money(dollars: number): string {
    const amount = cents(dollars)
    return this.language === "fr" ? `${amount} $`.replace(".", ",") : `$${amount}`
  }

  // -- a report under a ticket ---------------------------------------------

  /** The figures that place a verdict, in the order somebody reads them. */
  facts(...facts: unknown[]): string {
    return facts
      .map((fact) => trim(said(fact)))
      .filter(Boolean)
      .join(" · ")
  }

  /**
   * The first line of a report, which is the notification: a mark, one word saying
   * what is expected of you, and the figures. It has about eighty characters before
   * a phone stops showing it, so nothing goes in front of it.
   */
  verdict(name: Verdict, ...facts: unknown[]): string {
    const verdict = `${MARKS[name]} ${this.say(`verdict-${name}`)}`
    const placed = this.facts(...facts)
    return placed ? `${verdict} — ${placed}` : verdict
  }

  /** A notification's title: the verdict the comment opens on, and what it is about. */
  headline(name: Verdict, title: string): string {
    return this.say("headline", { verdict: this.say(`verdict-${name}`), title })
  }

  /**
   * A desktop notification's title and body, which are not the comment's: a desktop
   * shows a few lines of plain text, and a click on any of it opens the ticket. So
   * no address, no price, no duration, no backticks: the event and its project, then
   * the ticket's name and one sentence. A question is said without its options:
   * nobody answers one from there.
   */
  desktop(
    name: Verdict,
    title: string,
    { project = "", summary = "" }: { project?: string; summary?: unknown } = {},
  ): [string, string] {
    const [owner, called] = projectAndTitle(title, project)
    const kind = DESKTOP_EVENT[name]
    const event = this.say(kind ? `desktop-title-${kind}` : `verdict-${name}`)
    const heading = owner ? this.say("desktop-title-project", { event, project: owner }) : event
    const next = `desktop-next-${name}`
    const sentence =
      this.brief(bare(summary), GIST) || this.say(next in SAID ? (next as Phrase) : "desktop-next-failed")
    const body = [this.brief(bare(called), TITLE), sentence]
    if (name === "blocked") body.push(this.say("answer-in-ticket"))
    return [heading, body.filter(Boolean).map(escaped).join("\n")]
  }

  /**
   * One comment: the verdict, one sentence, one link. The order is the point — a
   * reader who stops after the first has the decision, one who stops after the
   * second has the story, and the third is where they go.
   */
  report(headline: string, ...rest: unknown[]): string {
    return [headline, ...rest]
      .map((line) => trim(said(line)))
      .filter(Boolean)
      .join("\n")
  }

  /** What the session said, cut on a word rather than mid-syllable. */
  brief(text: unknown, limit = BRIEF): string {
    const whole = flat(said(text))
    if (length(whole) <= limit) return whole
    const cut = head(whole, limit)
    const space = cut.lastIndexOf(" ")
    return `${trimEnd(space < 0 ? cut : cut.slice(0, space), " ,;:—-")}…`
  }

  /**
   * A blocked ticket's question, one line per idea, under its verdict: why it stops,
   * then the question laid out for the answer it wants — the two words that answer a
   * yes-no, a choice's options numbered on one line, so that “2” is an answer.
   */
  question(asked: Question): string[] {
    let ask = this.brief(asked.ask)
    if (asked.mode === "yes-no") ask = `${ask} → ${this.say("yes-or-no")}`
    let why = this.brief(asked.why)
    // The kind of thing it stopped on, in front of why: the console reads it back there.
    if (asked.category) {
      const category = this.say(`category-${asked.category}`)
      why = why ? this.say("because", { category, why }) : category
    }
    const laid = [why]
    if (asked.category === "browser" && (asked.profile || asked.url)) {
      laid.push(this.say("browser-where", { profile: asked.profile || "?", url: asked.url || "—" }))
    }
    if (asked.code) laid.push(`\`${asked.code}\``)
    // The commands a session could not run itself, before the question, which stays
    // the last line: that is where it is read back.
    laid.push(...asked.commands.map((command) => `\`${command}\``), ask)
    if (asked.mode === "choice") {
      laid.push(asked.options.map((option, index) => `${index + 1}. ${this.brief(option, 60)}`).join(" · "))
    }
    return laid.filter(Boolean)
  }

  /** What a session could not check, one line each, as a review report says it. */
  caveats(caveats: Iterable<unknown> | null | undefined): string[] {
    return Array.from(caveats ?? [])
      .filter((caveat) => trim(String(caveat)))
      .map((caveat) => this.say("caveat", { text: this.brief(caveat) }))
  }

  /** Whatever is worth saying, one paragraph each, blanks dropped. */
  paragraphs(...parts: unknown[]): string {
    return parts
      .map((part) => trim(said(part)))
      .filter(Boolean)
      .join("\n\n")
  }

  /**
   * A reason, read as a sentence rather than as a label: written lowercase and
   * unpunctuated for the journal, and the first thing said on a ticket.
   */
  sentence(text: string): string {
    const bared = trim(text)
    if (!bared) return ""
    const first = head(bared, 1)
    return first.toUpperCase() + bared.slice(first.length) + (/[.!?…]$/.test(bared) ? "" : ".")
  }

  /** What the run took, as facts for a verdict line rather than a sentence. */
  spent(seconds: number, cost: number): [string, string] {
    return [this.minutes(seconds), cost ? this.money(cost) : ""]
  }

  /** “PR #19”, which is how anybody refers to one out loud. */
  pullRequest(url: string | null | undefined): string {
    const number = /\/pull\/(\d+)/.exec(url ?? "")?.[1]
    return number ? this.say("pull-request", { number }) : ""
  }

  /** Where to go when the report is not enough: the session, then the log. */
  trace(resume: string, log: string, home = ""): string {
    const picker = home ? this.say("trace-picker", { home }) : ""
    return this.say("trace", { resume, picker, log })
  }

  /** What a ticket's comment says about a branch it already had, or nothing for a new one. */
  branchNote(worktree: BranchFacts): string {
    if (!worktree.reused) return ""
    const why = `branch-${worktree.why || "left"}`
    if (!(why in SAID)) throw new Error(`no such reason for a branch: ${why}`)
    const was = this.say("branch-there", {
      branch: worktree.branch ?? "",
      why: this.say(why as Phrase),
      commits: worktree.carried
        ? this.say("branch-own-commits", { count: worktree.carried })
        : this.say("branch-no-commit"),
    })
    const start = worktree.start ?? ""
    if (worktree.failure) return this.say("branch-as-it-stands", { was, start, failure: worktree.failure })
    return this.say("branch-rebased", { was, start })
  }

  /** What a ticket's comment says about an interrupted worktree, or nothing. */
  backupNote(worktree: { backup?: string }, base: string): string {
    return worktree.backup ? this.say("worktree-backup", { backup: worktree.backup, base }) : ""
  }

  /** What a pull request the runner opens says under the session's summary. */
  pullRequestBody(summary: string, url: string, session: string, commits: number): string {
    const count = this.count(commits, "commit")
    return this.say("pull-request-body", { summary, url, session, commits: count })
  }

  /**
   * The comment that joins the captures to a pull request: a table, page by page.
   * `link` says where a capture is shown from, and nothing when it cannot: the file
   * is named instead.
   */
  previewsComment(shots: readonly Shot[], link: (file: string) => string): string {
    const cell = (side: string, page: string) => {
      const found = shots.find((shot) => shot.side === side && shot.page === page)
      if (!found) return "—"
      const where = link(found.file)
      return where ? `![${side}](${where})` : found.file
    }
    const pages = [...new Set(shots.map((shot) => shot.page))]
    const rows = pages.map((page) => `| \`${page}\` | ${cell("before", page)} | ${cell("after", page)} |`)
    return (
      `### ${this.say("previews-title")}\n\n| | before | after |\n|---|---|---|\n` +
      `${rows.join("\n")}\n\n${this.say("previews-where")}`
    )
  }

  // -- what the session is told --------------------------------------------

  /**
   * The language a session is told to write in, or nothing at all. Nothing when the
   * configuration says nothing: every prompt already carries its own rule — write in
   * the language of the ticket, of the message. `reply` is the same sentence for a
   * session that is talking rather than working.
   */
  instruction({ reply = false }: { reply?: boolean } = {}): string {
    return this.asked ? this.say(reply ? "instruction-reply" : "instruction") : ""
  }
}
