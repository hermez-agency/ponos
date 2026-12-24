/**
 * The type a ticket runs as — `preparation.py`.
 *
 * A type somebody wrote is taken as written, always: the classification only ever fills an
 * empty column, so correcting it is one click that no later pass undoes. A guess the runner
 * will not act on blocks the ticket with the question and leaves the column empty: a type it
 * wrote would read, on the next pass, as one you had chosen.
 */

import {
  allowedModel,
  CLASSIFY_TIMEOUT_MINUTES,
  isCode,
  type Kind,
  type KindGuess,
  kindDoubt,
  kindNames,
  kindOf,
  kindPrompt,
  KINDS,
  namedKind,
  parseKind,
  type Project,
  PROPERTIES,
  prudentKind,
  Question,
  settleKind,
  titleOf,
  TYPES,
} from "@ponos/core"
import type { TicketRecord } from "@ponos/db"

import { comment, discussionOf } from "../reports/comments.ts"
import { holdCredits, outOfCredit } from "../reports/credits.ts"
import { fail } from "../reports/endings.ts"
import { answersTo } from "./answers.ts"
import { askShortly, writeColumn } from "./asking.ts"
import type { PreparationDesk } from "./desk.ts"

export interface Sorted {
  /** "" for a ticket run by what its project holds. */
  kind: Kind | ""
  /** What the classifying session answered, which says a code ticket's sub-type too; "" when none ran. */
  answer: string
}

/** Null when the ticket stops here. */
export async function kindFor(
  desk: PreparationDesk,
  ticket: TicketRecord,
  body: string,
  project: Project,
): Promise<Sorted | null> {
  const written = kindOf(ticket.kind)
  if (written || !desk.config.runner.classify) return { kind: written, answer: "" }
  if (desk.dryRun) {
    desk.say("    (dry run) no type — it would be classified before it runs")
    return { kind: "", answer: "" }
  }
  const answered = answeredKind(desk, ticket)
  if (!answered) return classify(desk, ticket, body, project)
  writeKind(desk, ticket, answered)
  desk.say(`    · type ${answered} — as answered on the ticket`)
  return { kind: answered, answer: "" }
}

function writeKind(desk: PreparationDesk, ticket: TicketRecord, kind: Kind): void {
  // Run as decided even so: the comment still says which type it was run as, and why.
  if (writeColumn(desk, "the type", () => desk.ledger.change(ticket.id, { kind }))) ticket.kind = kind
}

/** The type somebody answered the question of its type with; the newest that names one wins. */
function answeredKind(desk: PreparationDesk, ticket: TicketRecord): Kind | "" {
  const names = Object.fromEntries(KINDS.map((kind) => [kind, kindNames(kind)]))
  for (const { read, text } of answersTo(desk, ticket, "ticket.kind-unsure")) {
    const kind = read.kind === "option" ? kindOf(read.label) : namedKind(text, names)
    if (kind) return kind
  }
  return ""
}

async function classify(
  desk: PreparationDesk,
  ticket: TicketRecord,
  body: string,
  project: Project,
): Promise<Sorted | null> {
  const { voice } = desk
  const answer = await askKind(desk, ticket, body, project)
  if (answer === null) return null
  const guess = settleKind(parseKind(answer))
  const doubt = kindDoubt(guess, desk.config.runner.classify_confidence)
  if (doubt || !guess.kind) {
    askWhich(desk, ticket, guess, doubt || "unknown")
    return null
  }
  const { confidence, kind, reason, settled } = guess
  writeKind(desk, ticket, kind)
  const rather = settled ? ` — rather than ${settled}, which needs a commit` : ""
  desk.say(`    · classified as ${kind} (${confidence}) — ${reason}${rather}`)
  const level = voice.say(`confidence-${confidence || "low"}`)
  const name = TYPES[kind]
  comment(
    desk,
    ticket,
    voice.report(
      voice.verdict("classified", name, voice.say("confidence", { level })),
      voice.brief(reason),
      settled ? voice.say("kind-settled", { kind: name, other: TYPES[settled] }) : "",
      voice.say("classified-fix", { property: PROPERTIES.type }),
    ),
  )
  return { kind, answer }
}

/** What a short session says the type is: "" when it said nothing, null when out of credit. */
async function askKind(
  desk: PreparationDesk,
  ticket: TicketRecord,
  body: string,
  project: Project,
): Promise<string | null> {
  const about = { project: project.name, repository: isCode(project), comments: discussionOf(desk, ticket) }
  const outcome = await askShortly(desk, ticket, {
    about: "kind",
    prompt: kindPrompt(titleOf(ticket), body, about),
    model: allowedModel(desk.config.runner.classify_model),
    timeoutMinutes: CLASSIFY_TIMEOUT_MINUTES,
    failed: "the ticket could not be classified",
  })
  if (outcome && outOfCredit(desk, outcome)) {
    // Not a doubt about the ticket: it stays in ready, untouched, for the pass that has credit.
    holdCredits(desk, outcome)
    desk.say("    · out of credit before it could be classified — left in ready")
    return null
  }
  return outcome?.ok ? outcome.answer : ""
}

/** Block the ticket with the question of its type, one button per type the doubt is between. */
function askWhich(
  desk: PreparationDesk,
  ticket: TicketRecord,
  { alternative, kind, reason: why }: KindGuess,
  doubt: "unknown" | "unsure" | "hesitant",
): void {
  const { voice } = desk
  const property = PROPERTIES.type
  const reason = voice.say(`kind-${doubt}`)
  const prudent = kind && alternative ? prudentKind(kind, alternative) : ""
  const between = kind && alternative && prudent ? { first: TYPES[kind], second: TYPES[alternative], prudent: TYPES[prudent] } : null
  const question = Question.parse({
    ask: between
      ? voice.say("kind-question-between", { ...between, property })
      : voice.say("kind-question", { property }),
    mode: "choice",
    options: between ? [between.first, between.second] : Object.values(TYPES),
    why: [voice.sentence(reason), why].filter(Boolean).join(" "),
    category: "question",
  })
  fail(desk, ticket, {
    code: "ticket.kind-unsure",
    reason,
    detail: voice.paragraphs(voice.sentence(reason), why),
    blocked: true,
    question,
  })
}
