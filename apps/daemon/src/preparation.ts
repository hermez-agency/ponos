/**
 * Everything between a ticket coming off the board and its session starting —
 * `preparation.py`.
 *
 * Its project is found, its body read, its type and its model settled, its branch and its
 * folder drawn, and it is *claimed*. A ticket that cannot be used is failed here rather than
 * carried further, and one moved out of ready meanwhile is dropped: the move is the answer.
 *
 * **One ticket at a time**, in the pass's own turn: two prepared side by side would race over
 * the same repository, and one not claimed before it is worked on would be picked up again.
 */

import { join } from "node:path"

import {
  delivers,
  isBlank,
  isCode,
  isProjectless,
  knownEffort,
  missionOf,
  needTold,
  neededAccess,
  type Project,
  Question,
  shortId,
  slugify,
  STATUS,
  titleOf,
  trim,
  workedIn,
} from "@ponos/core"
import { agentOf, logFile, pendingFork, stateDir, type TicketRecord } from "@ponos/db"

import { checkAccess } from "./access.ts"
import { defaultBranch, ticketBranch } from "./git/repository.ts"
import type { PreparationDesk, PreparedJob } from "./preparation/desk.ts"
import { kindFor } from "./preparation/kind.ts"
import { settleModel, writtenModel } from "./preparation/model.ts"
import { nameTicket } from "./preparation/name.ts"
import { planBox, settlePlan } from "./preparation/plan.ts"
import { locate, repositoryFor } from "./preparation/project.ts"
import { subtypeFor } from "./preparation/subtype.ts"
import { carriedSession, claimTicket, sessionValue } from "./reports/columns.ts"
import { discussionOf } from "./reports/comments.ts"
import { isRefusal } from "./reports/desk.ts"
import { fail } from "./reports/endings.ts"
import { reviewBrief } from "./reviews.ts"
import { newSession } from "./session/launch.ts"

/** The ticket ready to be worked on, and taken; null when it is not to be. */
export async function prepare(desk: PreparationDesk, ticket: TicketRecord): Promise<PreparedJob | null> {
  const project = await locate(desk, ticket)
  if (!project) return null
  const body = await readBody(desk, ticket)
  if (body === null) return null
  // After the name, which the classification reads, and before the branch, which the type
  // decides whether there is one at all.
  const sorted = await sort(desk, ticket, body, project)
  if (!sorted) return null
  // A type only known now is a browser profile nobody took with the place.
  if (sorted.kind === "external" || sorted.kind === "publication") {
    const busy = desk.takeProfiles(ticket, sorted.kind)
    if (busy.length > 0) {
      desk.say(`    · ${titleOf(ticket)} — its browser profile ${busy.join(", ")} is in use`)
      return null
    }
  }
  const job = await drawJob(desk, ticket, body, sorted)
  // Before the plan and the model, which may cost a session of their own.
  if (!(await hasAccess(desk, job))) return null
  settlePlan(desk, job)
  if (!settleModel(desk, job)) return null
  sayJob(desk, job)
  if (!take(desk, job)) return null
  const twin = desk.dryRun ? "" : desk.secondAttempt(ticket)
  if (twin) desk.say(`    · ${titleOf(ticket)} — second attempt queued as “${twin}”`)
  return job
}

/** The ticket's mission, its page named when it had no title; null, failed, when unusable. */
async function readBody(desk: PreparationDesk, ticket: TicketRecord): Promise<string | null> {
  const { voice } = desk
  let body: string
  try {
    // « What was done » is the runner's, and not a brief.
    body = missionOf(desk.ledger.text(ticket.id))
  } catch (error) {
    if (!isRefusal(error)) throw error
    fail(desk, ticket, { code: "board.read-failed", reason: voice.say("unreadable"), detail: error.message })
    return null
  }
  const named = trim(ticket.title) !== ""
  if (isBlank(body)) {
    if (named) return ""
    const detail = voice.say("empty-ticket-detail")
    fail(desk, ticket, { code: "ticket.empty", reason: voice.say("empty-ticket"), detail, blocked: true })
    return null
  }
  // Before the branch is drawn, which is made of the title.
  if (!named && !desk.dryRun) await nameTicket(desk, ticket, body)
  return body
}

interface Sorted extends Pick<PreparedJob, "kind" | "project" | "reference" | "subtype"> {
  /** What the report says of the sub-type. */
  note: string
}

/** The type, the sub-type, and the project the type is worked in; null to stop here. */
async function sort(
  desk: PreparationDesk,
  ticket: TicketRecord,
  body: string,
  given: Project,
): Promise<Sorted | null> {
  const found = await kindFor(desk, ticket, body, given)
  if (!found) return null
  const { answer, kind } = found
  const project = kind === "code" && isProjectless(given.page_id) ? await repositoryFor(desk, ticket) : given
  if (!project) return null
  const worked = workedIn(project, kind)
  const reference = worked === project ? null : project.path
  // Only on the road of a code ticket: the column is ignored on the others.
  const refined = isCode(worked) ? await subtypeFor(desk, ticket, body, answer) : { subtype: "" as const, note: "" }
  return { kind, project: worked, reference, ...refined }
}

/** Where it runs, as whom, for what, in which session. */
async function drawJob(
  desk: PreparationDesk,
  ticket: TicketRecord,
  body: string,
  { kind, note, project, reference, subtype }: Sorted,
): Promise<PreparedJob> {
  const { board, config, ledger } = desk
  const short = shortId(ticket.id)
  const stem = `${slugify(project.name, 24)}-${short}`
  // Without a repository, an empty folder: the answer goes in the page, not in a pull request.
  let [branch, base, place] = ["", "", "scratch"]
  if (project.path) {
    const prefix = config.runner.branch_prefix
    place = "worktrees"
    base = config.runner.base_branch || (await defaultBranch(project.path))
    // The branch an earlier attempt left, under whatever title it had then.
    branch = (await ticketBranch(project.path, prefix, short)) || `${prefix}${slugify(titleOf(ticket))}-${short}`
  }
  // Stopped mid-sentence by a spent window, a session is carried on: starting over costs the
  // whole ticket again. A step chosen on the console waits for the run after it.
  const carried = carriedSession(ticket)
  const comments = discussionOf(desk, ticket)
  // Apart from the discussion, whose budget it would blow.
  const reviewed = reviewBrief(desk, ticket)
  return {
    ticket,
    project,
    branch,
    base,
    workdir: join(stateDir(), place, stem),
    body,
    session: carried || newSession(),
    resume: carried !== "",
    fork: carried ? null : pendingFork(board, ticket.id),
    log: logFile(stateDir(), short),
    sessionHome: "",
    model: writtenModel(desk, ticket),
    effort: knownEffort(ticket.effort),
    agent: ticket.role ? agentOf(ledger, ticket.role) : { name: "", brief: "", model: "" },
    goal: desk.goalOf(ticket),
    comments: reviewed ? [...comments, reviewed] : comments,
    notes: note ? [note] : [],
    kind,
    subtype,
    reference,
    delivers: delivers(kind, body),
    planning: "",
    plan: "",
    answer: "",
    chosen: false,
    escalated: false,
    secrets: {},
    workers: 0,
    review: "",
  }
}

/** False, blocked, when an access the ticket asks for is certainly missing. A dry run asks nothing. */
async function hasAccess(desk: PreparationDesk, { body, project, reference, ticket }: PreparedJob): Promise<boolean> {
  const needs = desk.dryRun ? [] : neededAccess(body)
  if (needs.length === 0) return true
  const place = { project: project.name, page: project.page_id, repository: project.path ?? reference }
  const findings = await checkAccess(desk, needs, place)
  for (const { need, state } of findings) {
    if (state === "unsure") desk.say(`    · access not checked, the ticket starts anyway: ${needTold(need)}`)
  }
  const missing = findings.filter(({ state }) => state === "absent")
  if (missing.length === 0) return true
  const { voice } = desk
  const why = voice.say("access-missing", { names: missing.map(({ need }) => needTold(need)).join(", ") })
  const code = "access.credentials"
  fail(desk, ticket, {
    code,
    reason: why,
    blocked: true,
    question: Question.parse({
      ask: voice.say("access-answer"),
      why,
      category: "access",
      code,
      commands: [...new Set(missing.flatMap(({ command }) => command ?? []))],
    }),
    note: missing.flatMap(({ said }) => (said ? `- ${voice.say(said.phrase, said.values)}` : [])).join("\n"),
  })
  return false
}

/** The job's lines in the log, and what its project has to say on the ticket. */
function sayJob(desk: PreparationDesk, job: PreparedJob): void {
  const { agent, branch, chosen, comments, kind, model, project, ticket } = job
  const parts = [
    project.name || "no project",
    ...(isCode(project) ? [project.path, branch] : ["document → the ticket's page"]),
    kind,
    agent.name && `as ${agent.name}`,
    chosen && `${model} (chosen)`,
    comments.length > 0 && `${comments.length} comment(s)`,
  ]
  desk.say(`  → ${titleOf(ticket)}\n    ${parts.filter(Boolean).join(" · ")}`)
  // A clone made a minute ago, a repository found by a way of last resort: the ticket runs,
  // and its comment says so, or the project's page would stay wrong.
  for (const line of [project.cloned, project.note].filter(Boolean)) {
    desk.say(`    · ${line}`)
    job.notes.push(line)
  }
}

/** Claim the ticket; false when it left ready before the claim took. */
function take(desk: PreparationDesk, job: PreparedJob): boolean {
  const { project, session, ticket } = job
  const claimed = claimTicket(desk, ticket, {
    status: STATUS.running,
    agent: desk.agentLabel,
    waiting: false,
    // Written now, not at the end: a ticket in progress is the one you want to look into.
    session: sessionValue(desk, session, project.path ?? ""),
    ...planBox(job),
  })
  // Somebody's move is the answer: no failure is written over it.
  if (!claimed) desk.say(`    · ${titleOf(ticket)} — not started: it left ready before its claim`)
  return claimed
}
