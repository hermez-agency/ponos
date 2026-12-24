/**
 * A validated pull request that needs a session before its merge — `delivery.py`.
 *
 * The branch as origin holds it is replayed in a worktree of its own; where git stops, a
 * session takes over, told what the ticket wanted, what the pull request changes and what
 * landed underneath. What it leaves is checked before anything leaves the machine: no rebase
 * half done, no marker left, the base underneath. Then the push, on a lease on the commit it
 * was replayed from, the CI, and the merge. Anything short of it is a question, with whatever
 * was reached pushed to a branch of its own.
 */

import { join } from "node:path"

import { type Project, shortId, STATUS } from "@ponos/core"
import { claim, enter, forgetRebases, type HistoryEntry, release, stateDir, type TicketRecord } from "@ponos/db"

import { rebuild, settle } from "../generated.ts"
import { pushAside, pushedOver, pushLeased } from "../git/push.ts"
import { rebasing } from "../git/rebase.ts"
import { beginReplay, type Replay, withMarkers } from "../git/replay.ts"
import { contains, type GitError, head, isDirty } from "../git/repository.ts"
import { removeWorktree } from "../git/worktrees.ts"
import { commentPullRequest, isBehind, pullRequestBody, pullRequestBranches } from "../github/pull-requests.ts"
import { type Job, NotStarted, type Outcome } from "../session/outcome.ts"
import { checked, type Checked, mend } from "./checks.ts"
import { addCost } from "./cost.ts"
import { type DeliveryDesk, errandJob } from "./desk.ts"
import {
  countReplay,
  forgiveReplays,
  merged,
  MOST_REBASES,
  movingBase,
  refusalOf,
  refused,
  reviewedAgain,
} from "./endings.ts"
import { leftForBase } from "./red-base.ts"
import { reportOf } from "./report.ts"

const listed = (files: readonly string[]): string => files.map((name) => `\`${name}\``).join(", ")

/**
 * Claimed like a publication, and for the same reason: two runners must not both resolve and
 * push the same branch.
 */
export async function resolve(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  project: Project,
  url: string,
): Promise<HistoryEntry | null> {
  const { board, line } = desk
  const { path } = project
  const branches = await pullRequestBranches(desk.github, url)
  if (!branches || path === null) {
    line.red.delete(ticket.id)
    desk.say(`  · ${ticket.title} — GitHub did not answer about ${url}, left validated`)
    return null
  }
  const doing = line.red.has(ticket.id) ? "repairing the red checks" : "resolving the conflicts"
  desk.say(`  ▸ ${ticket.title}\n    validated · ${doing} of ${url}`)
  if (desk.dryRun) {
    line.red.delete(ticket.id)
    return null
  }
  const workdir = join(stateDir(), "scratch", `resolve-${shortId(ticket.id)}`)
  // The model the ticket was worked with, unless the configuration names one for resolving.
  const model = desk.config.runner.resolve_model
  const job = errandJob(desk, ticket, project, { ...branches, workdir, ...(model ? { model, effort: "" } : {}) })
  desk.claimed.add(ticket.id)
  claim(board, ticket.id, "validated")
  try {
    const session = desk.sessionValue(job.session, path)
    desk.set(ticket, { status: STATUS.running, agent: desk.agentLabel, waiting: false, session })
    return await resolved(desk, { job, url, path })
  } finally {
    line.red.delete(ticket.id)
    release(board, ticket.id)
    await removeWorktree(path, workdir)
  }
}

/** One pull request being resolved, and the project's clone. */
interface Resolving {
  job: Job
  url: string
  path: string
}

async function resolved(desk: DeliveryDesk, resolving: Resolving): Promise<HistoryEntry | null> {
  const { voice } = desk
  const { job, url, path } = resolving
  const { ticket, branch, base, workdir } = job
  enter(desk.board, ticket.id, "rebase", base)
  const replay = await beginReplay(path, { branch, onto: base, workdir, settle })
  if (replay.error) return refused(desk, ticket, url, { refusal: replay.error })
  const onto = replay.onto.slice(0, 7)
  const files = listed(replay.conflicts) || voice.say("conflict-none")
  // Sent for its red checks, and nothing conflicted on the way.
  const onlyRed = desk.line.red.has(ticket.id) && replay.conflicts.length === 0
  const facts = onlyRed
    ? voice.say("red-facts", { branch, base, onto })
    : voice.say("conflict-facts", { branch, base, onto, files })
  let outcome: Outcome | null = null
  let told = ""
  if (replay.conflicts.length > 0) {
    job.body = await conflictBrief(desk, resolving, replay)
    try {
      outcome = await desk.runSession(job, "resolve", base)
    } catch (error) {
      if (!(error instanceof NotStarted)) throw error
      return desk.fail(ticket, { code: "session.not-started", reason: voice.say("no-session"), detail: error.message })
    }
    addCost(desk, ticket, outcome)
    told = reportOf(outcome.answer)
    const stopped = await stoppedShort(desk, job, replay, { outcome, facts, told })
    if (stopped) return stopped
  }
  const refusal = await pushResolution(desk, resolving, replay, facts)
  return refusal ?? mergeResolved(desk, resolving, voice.paragraphs(facts, told), outcome)
}

/** Where the session leaves the ticket short of a push; null when it finished its work. */
async function stoppedShort(
  desk: DeliveryDesk,
  job: Job,
  replay: Replay,
  { outcome, facts, told }: { outcome: Outcome; facts: string; told: string },
): Promise<HistoryEntry | null> {
  const { voice } = desk
  const { ticket, base, workdir } = job
  if (desk.outOfCredit(outcome)) return desk.requeue(ticket, "validated", outcome)
  if (!outcome.ok) {
    const open = voice.say("conflict-open", { base })
    return desk.fail(ticket, {
      code: "merge.conflict-decision",
      reason: open,
      detail: outcome.summary || outcome.error,
      blocked: true,
      question: outcome.question ?? (outcome.summary || open),
      note: voice.paragraphs(facts, told, await aside(desk, job, replay), desk.filed(job, outcome)),
    })
  }
  const problem = (await unfinished(desk, job, replay)) || (await rebuild(workdir, `origin/${base}`))
  if (!problem) return null
  return desk.fail(ticket, {
    code: "merge.conflict-unfinished",
    reason: voice.say("conflict-unfinished"),
    detail: problem,
    blocked: true,
    question: voice.say("conflict-unfinished-question", { problem }),
    note: voice.paragraphs(facts, told, await aside(desk, job, replay)),
  })
}

/** What a resolution that said it was done has not actually done, or "". */
async function unfinished({ voice }: DeliveryDesk, { workdir, base }: Job, replay: Replay): Promise<string> {
  if (await rebasing(workdir)) return voice.say("unfinished-rebase")
  const marked = withMarkers(workdir, replay.conflicts)
  if (marked.length > 0) return voice.say("unfinished-markers", { files: listed(marked) })
  if (!(await contains(workdir, replay.onto))) return voice.say("unfinished-base", { base })
  return (await isDirty(workdir)) ? voice.say("unfinished-dirty") : ""
}

/**
 * The resolution as far as it got, on a branch of its own: said, or "". Only a rebase carried
 * to its end: in the middle of one there is no commit worth reading.
 */
async function aside(desk: DeliveryDesk, { branch, workdir }: Job, replay: Replay): Promise<string> {
  const reached = await head(workdir)
  if (!reached || reached === replay.was || (await rebasing(workdir))) return ""
  const name = `${branch}-rebased-${reached.slice(0, 7)}`
  return (await pushAside(desk.github, workdir, name)) ? "" : desk.voice.say("conflict-aside", { branch: name })
}

/** Push the resolved branch on its lease; the refusal, or null. */
async function pushResolution(
  desk: DeliveryDesk,
  { job, url }: Resolving,
  replay: Replay,
  facts: string,
): Promise<HistoryEntry | null> {
  const { voice } = desk
  const { ticket, branch, workdir } = job
  const failure = await pushLeased(desk.github, workdir, branch, replay.was)
  if (!failure) {
    await reviewedAgain(desk, ticket, url)
    return null
  }
  const note = await aside(desk, job, replay)
  if (!pushedOver(failure)) {
    return desk.fail(ticket, { code: "merge.push-refused", reason: voice.say("push-refused"), detail: failure, note })
  }
  forgetRebases(desk.board, ticket.id)
  return desk.fail(ticket, {
    code: "merge.pushed-over",
    reason: voice.say("pushed-over", { branch }),
    detail: failure,
    blocked: true,
    question: voice.say("pushed-over-question", { branch }),
    note: voice.paragraphs(facts, note),
  })
}

/** Pushed: its checks waited for, mended once, then the merge. */
async function mergeResolved(
  desk: DeliveryDesk,
  { job, url }: Resolving,
  record: string,
  outcome: Outcome | null,
): Promise<HistoryEntry | null> {
  const { voice } = desk
  const { ticket } = job
  forgiveReplays(desk, ticket, url)
  const count = countReplay(desk, ticket, url)
  await commentPullRequest(desk.github, url, `Ponos — ${record}`)
  let checks = await checked(desk, job, url)
  let repair: Outcome | null = null
  if (checks.state === "failed") {
    const mended = await mend(desk, job, url, checks.said)
    checks = mended
    repair = mended.outcome
    if (repair && desk.outOfCredit(repair)) return desk.requeue(ticket, "validated", repair)
  }
  const held = await heldByChecks(desk, job, url, { checks, record })
  if (held) return held
  const refusal = await desk.line.inTurn(url, () => refusalOf(desk, url))
  if (refusal) return resolvedRefused(desk, job, url, { refusal, count, notes: [record, checks.said] })
  const facts = [voice.say("merged-with", { method: desk.config.runner.merge_method })]
  if (outcome) facts.push(voice.say("conflicts-resolved"), ...voice.spent(outcome.seconds, outcome.cost))
  const notes = [outcome ? voice.brief(outcome.summary) : "", record, checks.said]
  // The repair is on the ticket's cost already: its line in the history says the same.
  const cost = (outcome?.cost ?? 0) + (repair?.cost ?? 0)
  return {
    ...merged(desk, ticket, url, { facts, notes }),
    ...(outcome ? { session: outcome.session, seconds: Number(outcome.seconds.toFixed(1)) } : {}),
    ...(cost ? { cost_usd: cost } : {}),
  }
}

/** What the checks of a pushed resolution stop short of the merge, or null. */
async function heldByChecks(
  desk: DeliveryDesk,
  { ticket, project, base }: Job,
  url: string,
  { checks, record }: { checks: Checked; record: string },
): Promise<HistoryEntry | null> {
  const { voice } = desk
  if (checks.state === "billing") {
    desk.set(ticket, { status: "validated", block: "ci.billing" })
    desk.comment(ticket, voice.report(record, checks.said))
    return { ticket: ticket.title, id: ticket.id, status: "validated" }
  }
  if (checks.state === "failed" || checks.state === "unstarted") {
    forgetRebases(desk.board, ticket.id)
    const red = desk.line.red.has(ticket.id) ? "checks-red-mended" : "checks-red"
    return desk.fail(ticket, {
      code: "merge.checks-failed",
      reason: voice.say(red),
      detail: url,
      blocked: true,
      question: voice.say(`${red}-question`, { url }),
      note: voice.paragraphs(record, checks.said),
    })
  }
  if (checks.state === "base-red") return leftForBase(desk, { ticket, project, url, base }, [record, checks.said])
  return null
}

/** Pushed and green, and GitHub refused the merge all the same. */
async function resolvedRefused(
  desk: DeliveryDesk,
  { ticket, base }: Job,
  url: string,
  { refusal, count, notes }: { refusal: GitError; count: number; notes: [string, string] },
): Promise<HistoryEntry | null> {
  if (!isBehind(refusal)) return refused(desk, ticket, url, { refusal, notes })
  if (count >= MOST_REBASES) return movingBase(desk, ticket, url, base)
  desk.say(`    · ${base} moved again — left validated for the next pass`)
  desk.set(ticket, { status: "validated" })
  desk.comment(ticket, desk.voice.report(...notes, desk.voice.say("base-moved-again")))
  return { ticket: ticket.title, id: ticket.id, status: "validated" }
}

/** Everything the resolving session is told, under the ticket's own text. */
async function conflictBrief(desk: DeliveryDesk, { job, url }: Resolving, replay: Replay): Promise<string> {
  const { ticket, branch, base } = job
  return [
    desk.bodyOf(ticket).trim(),
    `# The pull request — ${url}`,
    (await pullRequestBody(desk.github, url)).trim() || "(no description)",
    "# Where the rebase stopped",
    `\`${branch}\` (at \`${replay.was.slice(0, 7)}\`) is being replayed onto ` +
      `\`origin/${base}\` (at \`${replay.onto.slice(0, 7)}\`). Git stopped on:\n${replay.conflicts
        .map((name) => `- \`${name}\``)
        .join("\n")}`,
    `# What landed on \`${base}\` since the branch left it`,
    `\`\`\`\n${replay.arrived || "(nothing git could list)"}\n\`\`\``,
    "# What the pull request changes",
    `\`\`\`diff\n${replay.diff}\n\`\`\`\n` +
      `The whole of it, and each commit: \`git log -p origin/${base}..${replay.was}\`.`,
  ]
    .filter(Boolean)
    .join("\n\n")
}
