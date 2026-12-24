/**
 * A validated ticket with no pull request: publish what it holds — `delivery.py`.
 *
 * The post, the email, the announcement: work whose last step is not a commit. A session is
 * given the page as it stands and told to put it where the ticket says. Publishing twice is
 * the one mistake this must not make: the ticket is claimed first, and the column it came
 * from written down, so that a run dying mid-publication comes back as a question.
 */

import { rmSync } from "node:fs"
import { join } from "node:path"

import { delivers, type Project, shortId, STATUS } from "@ponos/core"
import { claim, type HistoryEntry, privateDir, release, stateDir, type TicketRecord } from "@ponos/db"

import { type Job, NotStarted, type Outcome } from "../session/outcome.ts"
import { measures } from "./cost.ts"
import { type DeliveryDesk, errandJob } from "./desk.ts"

/** Whose gesture it was, when nobody moved the ticket, and the session that prepared it. */
export interface Prepared {
  forced: string
  outcome: Outcome
}

/**
 * The claim is let go once the ticket has left “in progress”, and not before: a write the
 * board never received leaves it there, and without the note a post that is already out would
 * be put back in ready, to go out a second time.
 */
export async function publish(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  project: Project,
  prepared?: Prepared,
): Promise<HistoryEntry | null> {
  const { board, voice } = desk
  desk.say(`  ▸ ${ticket.title}\n    validated · publishing what the ticket holds`)
  if (desk.dryRun) return null
  const body = desk.bodyOf(ticket, { done: true })
  const workdir = join(stateDir(), "scratch", `deliver-${shortId(ticket.id)}`)
  const job = errandJob(desk, ticket, project, { body, workdir, delivers: delivers("publication", body) })
  desk.claimed.add(ticket.id)
  claim(board, ticket.id, "validated")
  const session = desk.sessionValue(job.session, project.path ?? "")
  desk.set(ticket, { status: STATUS.running, agent: desk.agentLabel, waiting: false, session })
  privateDir(workdir)
  const since = new Date()
  let own: Outcome
  try {
    own = await desk.runSession(job, "publication")
  } catch (error) {
    if (!(error instanceof NotStarted)) throw error
    const stop = { code: "session.not-started", reason: voice.say("no-session"), detail: error.message }
    const failed = desk.fail(ticket, { ...stop, ...(prepared ? { outcome: prepared.outcome } : {}) })
    release(board, ticket.id)
    return failed
  }
  const outcome = prepared ? added(prepared.outcome, own) : own
  const back = desk.outOfCredit(outcome)
    ? desk.requeue(ticket, "validated", outcome)
    : desk.networkRetry(ticket, "validated", outcome, job.sessionHome)
  const note = back ? "" : voice.paragraphs(prepared?.forced, await desk.keptCommits(job, since))
  const done = back ?? (outcome.ok ? published(desk, job, outcome, note) : notPublished(desk, job, outcome, note))
  release(board, ticket.id)
  return done
}

/** The publishing session with the one that prepared the text: one price and one time. */
function added(prepared: Outcome, own: Outcome): Outcome {
  return {
    ...own,
    cost: prepared.cost + own.cost,
    seconds: prepared.seconds + own.seconds,
    turns: prepared.turns + own.turns,
  }
}

/** Its folder is kept, always: it is what somebody reads before trying again. */
function notPublished(desk: DeliveryDesk, job: Job, outcome: Outcome, note: string): HistoryEntry {
  const { voice } = desk
  const code = "publish.failed"
  const why = outcome.network
    ? desk.whyStopped(outcome, code)
    : { code, reason: voice.say("not-published"), detail: outcome.summary || outcome.error }
  return desk.fail(job.ticket, {
    ...why,
    blocked: outcome.blocked,
    question: outcome.question ?? outcome.summary,
    note: voice.paragraphs(note, desk.filed(job, outcome, voice.say("workdir-kept", { path: job.workdir }))),
    outcome,
  })
}

function published(desk: DeliveryDesk, job: Job, outcome: Outcome, note: string): HistoryEntry {
  const { voice } = desk
  const { ticket, project } = job
  rmSync(job.workdir, { recursive: true, force: true })
  const session = desk.sessionValue(outcome.session, job.sessionHome)
  desk.set(ticket, { status: "done", agent: desk.agentLabel, session, ...measures(outcome) })
  const facts = voice.spent(outcome.seconds, outcome.cost)
  const brief = voice.brief(outcome.summary)
  desk.comment(ticket, voice.report(voice.verdict("published", ...facts), brief, note))
  desk.say(`    ✓ ${ticket.title} — published`)
  const body = voice.report(voice.facts(...facts), brief, note)
  desk.tell(ticket, { event: "done", verdict: "published", body, project: project.name, summary: outcome.summary })
  return {
    ticket: ticket.title,
    id: ticket.id,
    status: "done",
    project: project.name,
    kind: "delivery",
    session: outcome.session,
    seconds: Number(outcome.seconds.toFixed(1)),
    cost_usd: outcome.cost,
  }
}
