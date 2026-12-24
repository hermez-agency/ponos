/** The endings every road of a ticket shares: ended on request, stopped, put back — `execution.py`. */

import { rmSync } from "node:fs"

import { STATUS, titleOf } from "@ponos/core"
import { type HistoryEntry, release } from "@ponos/db"

import { removeWorktree } from "../git/worktrees.ts"
import { networkRetry, outOfCredit, requeue } from "../reports/credits.ts"
import type { Outcome } from "../session/outcome.ts"
import { acknowledgeStop, stopRequested } from "../stopping.ts"
import type { ExecutionDesk, RunningJob } from "./desk.ts"

/** The line of history of a ticket that came back from its session. */
export function entry({ ticket, project }: RunningJob, outcome: Outcome, said: HistoryEntry): HistoryEntry {
  return {
    ticket: titleOf(ticket),
    id: ticket.id,
    status: "done",
    project: project.name,
    ...said,
    session: outcome.session,
    seconds: Number(outcome.seconds.toFixed(1)),
    cost_usd: outcome.cost,
  }
}

/** Ended from the console: whoever asked moves the ticket, and nothing is written over that. */
export function halted({ board, say }: ExecutionDesk, { ticket }: RunningJob, { stopped }: Outcome): HistoryEntry | null {
  const action = stopRequested(ticket.id)
  if (!stopped || !action) return null
  say(`    ■ ${titleOf(ticket)} — ended on request (${action})`)
  release(board, ticket.id)
  acknowledgeStop(ticket.id)
  return { ticket: titleOf(ticket), id: ticket.id, status: "stopped", reason: action }
}

/** Back in ready, when what stopped it is around the ticket: no credit left, or a cut of the network. */
export function putBack(
  desk: ExecutionDesk,
  { project, sessionHome, ticket }: RunningJob,
  outcome: Outcome,
  note = "",
): HistoryEntry | null {
  const home = sessionHome || (project.path ?? "")
  if (outOfCredit(desk, outcome)) return requeue(desk, ticket, STATUS.ready, outcome, { home, note })
  return networkRetry(desk, ticket, STATUS.ready, outcome, home)
}

export async function dropWorktree({ project, workdir }: RunningJob): Promise<void> {
  if (project.path) await removeWorktree(project.path, workdir)
}

/** The worktree of a ticket that failed, kept to be read or removed: what its report says of it. */
export async function keptWorktree({ config, voice }: ExecutionDesk, job: RunningJob): Promise<string> {
  const { branch, workdir } = job
  if (config.runner.keep_worktree_on_failure) return voice.say("worktree-kept", { path: workdir, branch })
  await dropWorktree(job)
  return ""
}

/** The same for the folder of a text. */
export function keptFolder({ config, voice }: ExecutionDesk, { workdir }: RunningJob): string {
  if (config.runner.keep_worktree_on_failure) return voice.say("workdir-kept", { path: workdir })
  rmSync(workdir, { recursive: true, force: true })
  return ""
}

export function questionOf({ voice }: ExecutionDesk, outcome: Outcome, detail: string) {
  if (outcome.killed) return voice.say("session-killed-question")
  return outcome.blocked ? (outcome.question ?? detail) : ""
}

export async function codeStopped(desk: ExecutionDesk, job: RunningJob, outcome: Outcome): Promise<HistoryEntry> {
  const why = desk.whyStopped(outcome, outcome.blocked ? "session.question" : "session.killed")
  return desk.fail(job.ticket, {
    ...why,
    blocked: outcome.blocked || outcome.killed !== "",
    question: questionOf(desk, outcome, why.detail),
    note: desk.filed(job, outcome, await keptWorktree(desk, job)),
    outcome,
  })
}

/**
 * Blocked on a ticket somebody has answered, without a question of its own: the work it
 * carries is what was asked for, and goes to review.
 */
export const answeredAnyway = ({ comments }: RunningJob, { blocked, overBudget, question }: Outcome): boolean =>
  blocked && question === null && !overBudget && comments.length > 0
