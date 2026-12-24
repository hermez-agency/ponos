/**
 * What a card waiting on you offers to do about it, and what doing it says — `decisions.py`.
 *
 * **Everything is read off the report the runner already writes**, and nothing new is kept: a
 * report is still a report after a restart, or on another machine. A session names what it
 * stopped on (`CATEGORY:`) and the runner writes that name in front of why, in either language.
 * A report without one — the runner's own, on a conflict or a red CI — is read off its words, a
 * guess that chooses which buttons to show. The buttons act on a click, never on the guess.
 *
 * A ticket stopped on the merge chain (`FIXABLE`) offers « Rebase, resolve and fix » before all
 * the rest. It is told by the ticket's block code and not by the report's words, and asked for
 * twice at most: the requests are counted on the page, where they are written.
 *
 * Every choice ends in a comment that says what was decided, which the next session reads as
 * the author's word, and in the move.
 */

import { DECIDED, FIXABLE } from "./blocks.ts"
import { QUESTION_CATEGORIES, type Question } from "./question.ts"
import { askedIn, MOST_CAVEATS } from "./question-reading.ts"
import type { Phrase } from "./said.ts"
import { flat, lines, trim, unaccented } from "./text.ts"
import { every, isReport, MARKS, openings, Voice } from "./voice.ts"

export type StopCategory = (typeof QUESTION_CATEGORIES)[number]

/** What each kind of stop offers beyond the session's own proposals, in the order drawn. */
const DEFAULTS = {
  question: ["instruct", "abandon"],
  access: ["done-retry", "instruct", "abandon"],
  manual: ["done-retry", "instruct", "abandon"],
  credits: ["retry", "model", "abandon"],
  ci: ["retry", "instruct", "model", "abandon"],
  conflict: ["retry", "instruct", "abandon"],
  split: ["split", "instruct", "abandon"],
  browser: ["done-retry", "instruct", "abandon"],
  other: ["retry", "instruct", "model", "abandon"],
} as const satisfies Record<StopCategory, readonly string[]>

/** What may be chosen on a ticket, by the column it waits in. */
export const CHOICES = {
  blocked: ["fix", "yes", "close", "option", "answer", "instruct", "done-retry", "retry", "model", "split", "abandon", "other"],
  review: ["validate", "rework", "fix-ci", "add-tests", "screenshots", "rebase", "caveat", "reject"],
} as const
export type Choice = (typeof CHOICES)["blocked" | "review"][number]

/**
 * The words that give a kind of stop away, folded, each the start of a word. Tried in this
 * order: conflicts resolved under checks that still fail are the checks' to answer for.
 */
const GIVEN_AWAY: readonly (readonly [StopCategory, readonly string[]])[] = [
  ["split", ["split", "decoup", "too big", "trop gros", "sub-ticket", "sous-ticket", "sous ticket"]],
  ["credits", ["credit", "quota", "budget", "spending limit", "plafond", "usage limit", "rate limit"]],
  ["ci", ["checks", "check ", "ci ", "ci,", "ci.", "workflow", "verification", "pipeline", "tests fail", "tests echouent", "build fail"]],
  ["conflict", ["conflict", "conflit", "rebase", "rejou", "replay", "keeps moving", "avance plus vite", "pushed to", "a pousse"]],
  [
    "access",
    [
      "access", "acces", "token", "jeton", "permission", "credential", "identifiant", "password", "mot de passe",
      "api key", "cle api", "cle d'api", "ssh", "not allowed", "pas autorise", "pas le droit", "forbidden", "unauthori",
      "401", "403", "sign in", "log in", "login", "connexion", "se connecter", "secret", "oauth", "2fa", "captcha",
    ],
  ],
  [
    "manual",
    [
      "by hand", "a la main", "manual", "manuel", "install", "physical", "physique", "reboot", "redemarr", "you need to",
      "you have to", "tu dois", "vous devez", "il faut que tu", "il faut que vous", "on your machine", "sur ta machine",
      "sur votre machine",
    ],
  ],
]

/** The ready-made reasons to send a pull request back, by the words of what could not be checked. */
const REWORK = [
  ["add-tests", ["test"]],
  ["screenshots", ["screenshot", "capture", "screen shot"]],
  ["rebase", ["rebase", "conflict", "conflit", "behind", "en retard sur"]],
] as const

/** The words of a question that proposes to close the ticket: a duplicate, nothing left to do. */
const CLOSING = [
  "clore", "clos", "cloture", "fermer", "ferme le", "ferme ce", "close", "closing", "doublon", "duplicate",
  "rien a faire", "rien a changer", "nothing to do", "nothing to change", "mark it done", "mark it as done",
  "marquer comme termine", "passer en done", "move it to done",
]

/** How many times « Rebase, resolve and fix » is asked for on one ticket still not merged. */
export const MOST_FIXES = 2

/** Why a blocked ticket stopped, as its last report says it. */
export interface Blockage {
  category: StopCategory
  /** Why it stops, in one sentence. */
  reason: string
  /** What is done already. */
  done: string
  question: Question | null
  /** What else the report said, under its question. */
  detail: string
  /** Whether the session named the category, rather than its words giving it away. */
  declared: boolean
  /** Whether there is a report at all: a ticket set aside by hand has none. */
  reported: boolean
  /** A browser block's profile, and the page that stopped it. */
  profile: string
  url: string
}

/** What a ticket in review brought back, as its last report says it. */
export interface Delivered {
  summary: string
  pullRequest: string
  caveats: string[]
  /** The rest of the verdict line: where the work is, how long it took. */
  facts: string
}

/** One thing the panel offers, and what it needs before it can be done. */
export interface Solution {
  key: Choice
  /** The column the ticket goes to. */
  column: "ready" | "done" | "cancelled" | "validated"
  /** "": a click; "text": words are required; "note": they are welcome; "titles": a sub-ticket a line. */
  needs: "" | "text" | "note" | "model" | "titles"
  /** The option's own words, or an instruction ready to edit. */
  text: string
  /** From one, for the session's own options; 0 otherwise. */
  number: number
  /** « Rebase, resolve and fix » alone: how many times already, and whether that is as many as may be. */
  tried?: number
  spent?: boolean
}

const solution = (key: Choice, column: Solution["column"], more: Partial<Solution> = {}): Solution => {
  return { key, column, needs: "", text: "", number: 0, ...more }
}

/** Lowercase, without accents and on one line: what the words above are looked for in. */
const fold = (text: string): string => flat(unaccented(text).toLowerCase().replaceAll("’", "'"))

function opensAWord(words: readonly string[], folded: string): boolean {
  return words.some((word) => {
    for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) {
      if (!/[a-z]/.test(folded.charAt(at - 1))) return true
    }
    return false
  })
}

/** The kind of stop a report's words give away; a question mark alone is a decision to make. */
export function classifyStop(...texts: string[]): StopCategory {
  const folded = ` ${texts.filter(Boolean).map(fold).join(" ")} `
  const found = GIVEN_AWAY.find(([, words]) => opensAWord(words, folded))
  return found?.[0] ?? (folded.includes("?") ? "question" : "other")
}

/** Whether a question proposes to close the ticket. A free one is answered in words. */
export function proposesClosing(asked: Question | null): boolean {
  if (!asked || asked.mode === "free") return false
  return opensAWord(CLOSING, ` ${fold([asked.ask, ...asked.options].join(" "))} `)
}

/** The category a reason opens on, and the reason after it. */
function labelled(line: string): [StopCategory | "", string] {
  for (const category of QUESTION_CATEGORIES) {
    for (const named of every(`category-${category}`)) {
      if (line === named) return [category, ""]
      const separator = [" : ", ": "].find((one) => line.startsWith(named + one))
      if (separator) return [category, trim(line.slice(named.length + separator.length))]
    }
  }
  return ["", line]
}

const lastReport = (comments: readonly string[]): string => trim(comments.findLast((text) => isReport(text)) ?? "")

/** The lines of a text that say something. */
const spoken = (text: string): string[] => lines(text).map((line) => trim(line)).filter(Boolean)

/** What follows the verdict on its line. */
function factsOf(verdict: string): string {
  const at = verdict.indexOf(" — ")
  return at < 0 ? "" : trim(verdict.slice(at + 3))
}

/** A browser block's profile and page, and the reason's lines without that one. */
function whereOf(told: string[]): { profile: string; url: string; told: string[] } {
  const opened = openings("browser-where")
  const index = told.findIndex((line) => opened.some((opening) => line.startsWith(opening)))
  const line = told[index]
  if (line === undefined) return { profile: "", url: "", told }
  const [profile = ""] = /`([^`]+)`/.exec(line)?.slice(1) ?? []
  const [url = ""] = /https?:\/\/\S+/.exec(line) ?? []
  return { profile: profile === "?" ? "" : profile, url, told: told.toSpliced(index, 1) }
}

/**
 * Why a blocked ticket stopped, read off the last report on its page. A report that is no
 * blocked one — the ticket was set aside by hand — says nothing of why, like no report at all.
 */
export function blockageOf(comments: readonly string[]): Blockage {
  const report = lastReport(comments)
  if (!report.startsWith(MARKS.blocked)) {
    return { category: "other", reason: "", done: "", question: null, detail: "", declared: false, reported: false, profile: "", url: "" }
  }
  const at = report.indexOf("\n\n")
  const [first, rest] = at < 0 ? [report, ""] : [report.slice(0, at), report.slice(at + 2)]
  const [verdict = "", ...said] = spoken(first)
  const done = factsOf(verdict)
  const asked = askedIn(report)
  // Between the verdict and the question: why it stops, when the session said.
  const { profile, url, told } = whereOf(asked ? said.slice(0, asked.mode === "choice" ? -2 : -1) : said)
  const [named, why] = labelled(told.join(" "))
  const category = named || classifyStop(why, asked?.ask ?? "", rest)
  return {
    category,
    reason: why || (asked?.ask ?? ""),
    done,
    question: asked && { ...asked, category, done, why },
    detail: flat(rest),
    declared: named !== "",
    reported: true,
    profile,
    url,
  }
}

/** What a ticket in review brought back: the verdict, the session's sentence, the pull request, what to check. */
export function deliveredOf(comments: readonly string[]): Delivered {
  const [verdict = "", ...said] = spoken(lastReport(comments))
  const opened = openings("caveat")
  const caveats = said.flatMap((line) => {
    return opened.filter((opening) => line.startsWith(opening)).map((opening) => trim(line.slice(opening.length)))
  })
  const pullRequest = said.find((line) => /^https?:\/\/\S+\/pull\/\d+\S*$/.test(line)) ?? ""
  const summary = said.find((line) => line !== pullRequest && !opened.some((opening) => line.startsWith(opening)))
  return { summary: summary ?? "", pullRequest, caveats, facts: factsOf(verdict) }
}

/** How many times « Rebase, resolve and fix » was asked for on that page, in either language. */
export function fixesOf(comments: readonly string[]): number {
  const asked = [new Voice("en"), new Voice("fr")].map((voice) => voice.say("decision", { choice: voice.say("decided-fix") }))
  return comments.filter((text) => asked.some((line) => text.includes(line))).length
}

/** « Rebase, resolve and fix », for a ticket stopped on `code`; null where nothing in the branch would help. */
export function fixing(code: string, tried = 0): Solution | null {
  if (!FIXABLE.has(code)) return null
  return solution("fix", "ready", { needs: code === DECIDED ? "note" : "", tried, spent: tried >= MOST_FIXES })
}

export interface Unblocking {
  /** Whether the ticket may be run again on another model. */
  models?: boolean
  /** Whether an abandoned ticket is filed as cancelled, rather than as done. */
  cancel?: boolean
  /** The ticket's block code, and how many times the fix was asked for. */
  code?: string
  tried?: number
}

/**
 * What a blocked ticket offers: the fix, the session's own proposals, what its kind of stop
 * calls for, and always, last, an instruction of your own. The options of a ticket too big for
 * one are the sub-tickets it proposes: they go into the split.
 */
export function unblockingChoices(found: Blockage, { models = true, cancel = false, code = "", tried = 0 }: Unblocking = {}): Solution[] {
  const { question: asked, category } = found
  const splits = category === "split"
  const fix = fixing(code, tried)
  const offered: Solution[] = fix ? [fix] : []
  if (asked?.mode === "yes-no") offered.push(solution("yes", "ready"))
  if (proposesClosing(asked) && !splits) offered.push(solution("close", "done"))
  if (asked?.mode === "choice" && !splits) {
    offered.push(...asked.options.map((text, index) => solution("option", "ready", { text, number: index + 1 })))
  }
  if (asked && asked.mode !== "choice") offered.push(solution("answer", "ready", { needs: "text" }))
  for (const key of DEFAULTS[category]) {
    if (key === "model" && !models) continue
    if (key === "split") offered.push(solution(key, "done", { needs: "titles", text: (asked?.options ?? []).join("\n") }))
    else if (key === "model") offered.push(solution(key, "ready", { needs: "model" }))
    else if (key === "abandon") offered.push(solution(key, cancel ? "cancelled" : "done", { needs: "note" }))
    else offered.push(solution(key, "ready", { needs: key === "instruct" ? "text" : "note" }))
  }
  return [...offered, solution("other", "ready", { needs: "text" })]
}

export interface Deciding {
  /** What the pull request's checks say together: `checksState`. */
  checks?: string
  /** Whether the board has the column the runner delivers from; without it, a validated ticket is a done one. */
  validate?: boolean
  cancel?: boolean
}

/** What a ticket in review offers: validate it, send it back — ready-made for what is known to be missing — or reject it. */
export function decidingChoices(found: Delivered, voice: Voice, { checks = "", validate = true, cancel = false }: Deciding = {}): Solution[] {
  const offered = [solution("validate", validate ? "validated" : "done"), solution("rework", "ready", { needs: "text" })]
  if (checks === "failed") offered.push(solution("fix-ci", "ready", { needs: "text", text: voice.say("told-fix-ci") }))
  const seen = new Set<Choice>()
  for (const [index, caveat] of found.caveats.slice(0, MOST_CAVEATS).entries()) {
    const folded = fold(caveat)
    const key = REWORK.find(([, words]) => words.some((word) => folded.includes(word)))?.[0] ?? "caveat"
    if (seen.has(key)) continue
    if (key !== "caveat") seen.add(key)
    const text = key === "caveat" ? voice.say("told-caveat", { caveat }) : `${voice.say(`told-${key}`)} — ${caveat}`
    offered.push(solution(key, "ready", { needs: "text", text, number: index + 1 }))
  }
  return [...offered, solution("reject", cancel ? "cancelled" : "done", { needs: "note" })]
}

/** What the panel was given with a choice. */
export interface Given {
  model?: string
  titles?: readonly string[]
  pullRequest?: string
}

/** A choice, named the way the ticket is told it: “run it again on opus”. */
export function choiceLabel(voice: Voice, { key, number, text, column }: Solution, { model = "", titles = [] }: Given = {}): string {
  if (key === "option") return voice.say("decided-option", { number, option: text })
  if (key === "model") return voice.say("decided-model", { model: model || "…" })
  if (key === "split") {
    const named = titles.map((title) => trim(title)).filter(Boolean)
    return named.length > 0 ? voice.say("decided-split", { count: named.length, titles: named.join(" · ") }) : voice.say("offer-split")
  }
  if (column === "cancelled" && (key === "abandon" || key === "reject")) return voice.say(`decided-${key}-cancelled`)
  return voice.say(`decided-${key}` satisfies Phrase)
}

/** What a choice that carries no words of its own tells the next session. */
function instructionOf(voice: Voice, { key, number, text }: Solution): string {
  if (key === "yes") return voice.say("relayed-yes")
  if (key === "option") return voice.say("relayed-option", { number, option: text })
  if (key === "done-retry" || key === "retry" || key === "close") return voice.say(`told-${key}`)
  return ""
}

/**
 * What the ticket is told about a choice, a line each: the decision, then what the next session
 * is to read. The fix carries its mission whatever was typed.
 */
export function choiceTold(voice: Voice, chosen: Solution, text = "", given: Given = {}): string[] {
  const words = trim(text)
  const decision = voice.say("decision", { choice: choiceLabel(voice, chosen, given) })
  if (chosen.key === "fix") {
    return [
      decision,
      ...(given.pullRequest ? [voice.say("told-fix-pr", { url: given.pullRequest })] : []),
      ...lines(voice.say("told-fix")),
      ...(words ? [voice.say("told-fix-choice", { text: flat(words) })] : []),
    ]
  }
  return [decision, ...lines(words || instructionOf(voice, chosen)).filter((line) => trim(line))]
}

/** What the checks of a pull request say together. */
export function checksState(checks: readonly { bucket?: string }[]): "passed" | "failed" | "pending" | "none" {
  const buckets = new Set(checks.map(({ bucket }) => bucket ?? ""))
  if (buckets.size === 0) return "none"
  if (buckets.has("fail") || buckets.has("cancel")) return "failed"
  return buckets.has("pending") ? "pending" : "passed"
}
