/**
 * A ticket worked outside a repository — a text, an external action, a publication prepared —
 * whose deliverable is written on its page, `execution.py`.
 */

import { rmSync } from "node:fs"
import { join } from "node:path"

import {
  calledTicket,
  claimedKind,
  extractResult,
  firstLine,
  type Kind,
  kindOf,
  pageReport,
  publicId,
  STATUS,
  titleOf,
  trim,
} from "@ponos/core"
import { bornOf, type HistoryEntry, privateDir, switchedKind, switchKind } from "@ponos/db"

import { measures } from "../delivery/cost.ts"
import { forced as forcedBy } from "../delivery/forced.ts"
import { publish } from "../delivery/publish.ts"
import { localCommits } from "../git/repository.ts"
import { TemplateError, template } from "../prompts/fill.ts"
import { DOCUMENT } from "../prompts/frames.ts"
import { writeResult } from "../reports/columns.ts"
import { isRefusal } from "../reports/desk.ts"
import { writeDone } from "../reports/guarded.ts"
import { tell } from "../reports/tell.ts"
import { type Job, NotStarted, type Outcome } from "../session/outcome.ts"
import { pullRequestsOpened } from "../session/transcripts.ts"
import { ANSWER, answerIn } from "./answer.ts"
import type { ExecutionDesk, RunningJob } from "./desk.ts"
import { diagnosed } from "./diagnosis.ts"
import { placeSkills } from "./skills.ts"
import { answeredAnyway, entry, halted, keptFolder, putBack, questionOf } from "./kept.ts"
import { runSession } from "./session.ts"

export async function executeText(desk: ExecutionDesk, job: RunningJob): Promise<HistoryEntry | null> {
  const { config, say, voice } = desk
  const { kind, ticket, workdir } = job
  privateDir(workdir)
  placeSkills(desk, job)
  job.adoptable = true
  const since = new Date()
  let outcome: Outcome
  try {
    outcome = await runSession(desk, job, template(config.runner.document_prompt_file, DOCUMENT))
  } catch (error) {
    if (!(error instanceof NotStarted || error instanceof TemplateError)) throw error
    return desk.fail(ticket, { code: "session.not-started", reason: voice.say("no-session"), detail: error.message })
  }
  const stopped = halted(desk, job, outcome) ?? putBack(desk, job, outcome) ?? switchedToCode(desk, job, outcome)
  if (stopped) return stopped
  const content = answerIn(workdir) || extractResult(outcome.answer).result
  // No cause found is a diagnostic's right ending, whatever it wrote on the way.
  const anyway = content !== "" && kind !== "diagnostic" && answeredAnyway(job, outcome)
  if (anyway) {
    say("    · blocked without a question, its answer written — sent to review")
    outcome = { ...outcome, ok: true, blocked: false }
  }
  if (!outcome.ok || !content) return textFailed(desk, job, outcome, content)
  const kept = await keptCommits(desk, job, since)
  if (kind === "diagnostic") {
    // Beside its report, which its fix tickets are drawn from.
    if (kept) desk.comment(ticket, kept)
    return diagnosed(desk, job, outcome, content)
  }
  const { note, opened } = pullRequestsFound(desk, outcome)
  const prepares = kind === "publication"
  return deliverText(desk, job, outcome, prepares ? content : voice.paragraphs(content, kept), {
    review: anyway || opened !== "",
    file: join(workdir, ANSWER),
    note: prepares ? voice.paragraphs(note, kept) : note,
    pullRequest: opened,
  })
}

/**
 * It says its ticket is code: given the right type and put back in ready. Once, or two
 * sessions that disagree would send it back and forth.
 */
function switchedToCode(desk: ExecutionDesk, job: RunningJob, outcome: Outcome): HistoryEntry | null {
  const { board, ledger, say, voice } = desk
  const { kind, reference, ticket, workdir } = job
  if (kind === "code" || kind === "diagnostic" || !reference || claimedKind(outcome.answer) !== "code") return null
  if (switchedKind(board, ticket.id)) {
    say("    · it says it is code again — already switched once, not again")
    return null
  }
  const name = desk.kindName("code")
  try {
    ledger.change(ticket.id, { kind: "code" })
  } catch (error) {
    if (!isRefusal(error)) throw error
    say(`  ! the type could not be written: ${firstLine(error)}`)
    return null
  }
  ticket.kind = "code"
  switchKind(board, ticket.id)
  rmSync(workdir, { recursive: true, force: true })
  say(`    ↩ ${titleOf(ticket)} — the session says it is code: made ${name}, back in ready`)
  desk.set(ticket, { status: STATUS.ready, ...measures(outcome) })
  const facts = voice.spent(outcome.seconds, outcome.cost)
  const switched = voice.say("kind-switched", { property: "Type", kind: name })
  desk.comment(ticket, voice.report(voice.verdict("requeued", ...facts), voice.brief(outcome.summary), switched))
  return entry(job, outcome, { status: "requeued", kind: "code" })
}

function textFailed(desk: ExecutionDesk, job: RunningJob, outcome: Outcome, content: string): HistoryEntry {
  const { voice } = desk
  const { blocked, killed, ok, question, summary } = outcome
  const code = blocked ? "session.question" : content ? "session.killed" : "session.no-answer"
  const why = desk.whyStopped(outcome, code)
  const detail = !content && ok ? voice.say("no-answer-detail", { summary }) : why.detail
  return desk.fail(job.ticket, {
    ...why,
    detail,
    blocked: blocked || !content || killed !== "",
    question: questionOf(desk, outcome, detail) || (question ?? detail),
    note: desk.filed(job, outcome, keptFolder(desk, job)),
    outcome,
  })
}

/** The pull requests a session opened on its own: the last one is the ticket's, and is reviewed. */
function pullRequestsFound({ say, voice }: ExecutionDesk, { log }: Outcome): { opened: string; note: string } {
  const all = pullRequestsOpened(log)
  const [opened = "", ...others] = all.toReversed()
  if (!opened) return { opened, note: "" }
  say(`    · the session opened ${all.join(", ")} itself — attached, sent to review`)
  const also = others.length > 0 && voice.say("pull-requests-also", { urls: others.toReversed().join(", ") })
  return { opened, note: voice.paragraphs(voice.say("pull-request-adopted", { url: opened }), also) }
}

/** What it committed in the project's own clone and nobody will push: said, on its schedule too. */
export async function keptCommits(desk: ExecutionDesk, job: Job, since: Date): Promise<string> {
  const { board, config, ledger, say, voice } = desk
  const { delivers, project, ticket } = job
  const repository = ("reference" in job && typeof job.reference === "string" && job.reference) || project.path
  if (delivers || !repository || desk.dryRun) return ""
  const kept = await localCommits(repository, since, config.runner.branch_prefix)
  if (kept.size === 0) return ""
  const files = [...new Set([...kept.values()].flat())]
  const names = files.map((name) => `\`${name}\``).join(", ")
  const own = "kind" in job && typeof job.kind === "string" ? kindOf(job.kind) : ""
  const kind = desk.kindName((own || desk.kindOf(ticket) || "publication") satisfies Kind)
  say(`    · committed, not pushed — a ${kind} opens no pull request: ${names}`)
  const schedule = bornOf(board, ticket.id)
  if (schedule) {
    const called = calledTicket(ticket.title, publicId(ticket))
    try {
      ledger.comment(schedule, voice.say("schedule-writes", { ticket: called, names, repository, kind }))
    } catch (error) {
      if (!isRefusal(error)) throw error
      say(`    ! the schedule could not be warned: ${firstLine(error)}`)
    }
  }
  const branches = [...kept.keys()].map((branch) => `\`${branch}\``).join(", ")
  return voice.say("commits-kept", { files: voice.count(files.length, "file"), repository, names, branches, kind })
}

export interface Delivered {
  /** Somebody reads it before it is done. */
  review?: boolean
  /** Where the text still is, when the board refuses it. */
  file?: string
  note?: string
  pullRequest?: string
}

/** The text written on the ticket, and the ticket moved; published at once when its validation is forced. */
export async function deliverText(
  desk: ExecutionDesk,
  job: RunningJob,
  outcome: Outcome,
  content: string,
  { file = "", note = "", pullRequest = "", review = false }: Delivered = {},
): Promise<HistoryEntry> {
  const { voice } = desk
  const { kind, project, ticket, workdir } = job
  const { answer, summary } = outcome
  try {
    writeResult(desk, ticket, content, { strict: true })
    writeDone(desk, ticket, pageReport(voice, { status: "done", summary, pullRequest, answer }), { strict: true })
  } catch (error) {
    if (!isRefusal(error)) throw error
    return desk.fail(ticket, {
      code: "board.write-failed",
      reason: voice.say("answer-not-written"),
      detail: firstLine(error),
      note: desk.filed(job, outcome, file && voice.say("answer-on-disk", { path: file })),
      outcome,
    })
  }
  rmSync(workdir, { recursive: true, force: true })
  const prepared = kind === "publication"
  const forced = prepared && !pullRequest ? forcedBy(desk, "publication", project, ticket) : ""
  const paused = desk.isPaused()
  const postponed = forced !== "" && (paused || (await desk.underReserve()))
  const at = { agent: desk.agentLabel, session: desk.sessionValue(outcome.session, job.sessionHome || (project.path ?? "")) }
  desk.set(ticket, {
    ...at,
    ...measures(outcome),
    ...(pullRequest && { pull_request: pullRequest }),
    ...(postponed && { status: STATUS.validated }),
    ...(!forced && { status: prepared || review ? STATUS.review : STATUS.done }),
  })
  if (forced) desk.say(`    · ${forced}`)
  if (forced && !postponed) {
    const published = await publish(desk, ticket, project, { forced, outcome })
    if (published) return published
  }
  let following = ""
  if (forced) following = voice.paragraphs(forced, voice.say(paused ? "forced-postponed-paused" : "forced-postponed"))
  else if (prepared) following = voice.say("prepared-next", { validated: STATUS.validated })
  const verdict = forced ? "waiting" : prepared ? "prepared" : review ? "review" : "read"
  const blocks = content.split("\n\n").filter((part) => trim(part)).length
  const facts = [
    voice.say("in-the-page"),
    prepared ? voice.say("nothing-published") : voice.count(blocks, "block"),
    ...voice.spent(outcome.seconds, outcome.cost),
  ]
  const brief = voice.brief(summary)
  desk.comment(ticket, voice.report(voice.verdict(verdict, ...facts), brief, ...voice.caveats(outcome.caveats), following, note))
  const unpublished = verdict === "prepared" ? ", nothing published: in review" : ""
  desk.say(`    ✓ ${titleOf(ticket)} — ${blocks} block(s) written to the ticket${unpublished}`)
  const body = voice.report(voice.facts(...facts), brief, following)
  tell(desk, ticket, { event: "done", verdict, body, project: project.name, summary, result: content })
  return entry(job, outcome, {
    kind: prepared ? "publication" : "document",
    blocks,
    ...(pullRequest && { pull_request: pullRequest }),
  })
}
