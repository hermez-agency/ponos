/**
 * A ticket of code: a worktree, a session, and a branch brought up to date, checked, pushed
 * and opened as a pull request — `execution.py`.
 */

import {
  clippedPlan,
  codeAppendix,
  extractResult,
  Question,
  STATUS,
  titleOf,
  titledBySubtype,
  trim,
  writtenPlan,
} from "@ponos/core"
import { enter, type HistoryEntry, reviewing, type TicketValues } from "@ponos/db"

import { CLAUDE_FILE, AGENTS_FILE, committedAgentFiles, prepareAgentFiles } from "../agent-files.ts"
import { measures } from "../delivery/cost.ts"
import { forced as forcedBy, type Forced, forceMerge } from "../delivery/forced.ts"
import { settle } from "../generated.ts"
import { pushBranch } from "../git/push.ts"
import { rebase } from "../git/rebase.ts"
import { commitsAhead, diffStat, GitError, hasRef, head, isDirty } from "../git/repository.ts"
import { addWorktree, exclusions, fetch, type Worktree } from "../git/worktrees.ts"
import { openPullRequest, pullRequestHead } from "../github/pull-requests.ts"
import { log as journal } from "../log.ts"
import { TemplateError, template } from "../prompts/fill.ts"
import { DEFAULT } from "../prompts/frames.ts"
import { writeResult } from "../reports/columns.ts"
import { Unreachable } from "../reports/guarded.ts"
import { tell } from "../reports/tell.ts"
import { isNetworkError } from "../resources.ts"
import { selfReview } from "../review.ts"
import { answerReviews, reviewBrief } from "../reviews.ts"
import { NotStarted, type Outcome } from "../session/outcome.ts"
import { planSetup, runSetup } from "../setup.ts"
import { isDoneElsewhere, isSettled, reportIn } from "./answer.ts"
import { throughCi } from "./ci.ts"
import type { ExecutionDesk, RunningJob } from "./desk.ts"
import { beside, secretsFor } from "./given.ts"
import { answeredAnyway, codeStopped, dropWorktree, entry, halted, keptWorktree, putBack } from "./kept.ts"
import { attachPreviews, takePreviews } from "./previews.ts"
import { logOf, runSession } from "./session.ts"
import { placeSkills } from "./skills.ts"
import { deliverText } from "./text.ts"

export async function executeCode(desk: ExecutionDesk, job: RunningJob): Promise<HistoryEntry> {
  const { config, say, voice } = desk
  const { base, branch, ticket, workdir } = job
  // Taken back from a runner before this one: its worktree is what its session works in.
  if (!job.adopted) {
    const refused = await madeReady(desk, job)
    if (refused) return refused
  }
  job.adoptable = true
  let outcome: Outcome
  try {
    outcome = await runSession(desk, job, template(config.runner.prompt_file, DEFAULT), { own: true })
  } catch (error) {
    if (!(error instanceof NotStarted || error instanceof TemplateError)) throw error
    await dropWorktree(job)
    return desk.fail(ticket, { code: "session.not-started", reason: voice.say("no-session"), detail: error.message })
  }
  const ahead = () => commitsAhead(workdir, base)
  const kept = (await ahead()) > 0 ? voice.say("credit-spent-kept", { branch }) : ""
  const stopped = halted(desk, job, outcome) ?? putBack(desk, job, outcome, kept)
  if (stopped) return stopped
  if (job.planning === "propose") {
    const proposed = await planProposed(desk, job, outcome)
    if (proposed) return proposed
  }
  if (answeredAnyway(job, outcome) && (await ahead()) > 0) {
    say("    · blocked without a question, its work committed — sent to review")
    outcome = { ...outcome, ok: true, blocked: false }
  }
  if (!outcome.ok) return codeStopped(desk, job, outcome)
  if ((await ahead()) === 0) return nothingCommitted(desk, job, outcome)
  return checkedAndSent(desk, job, outcome)
}

// -- before the session ------------------------------------------------------------

/** Its worktree made, set up and given its skills; how it failed otherwise. */
async function madeReady(desk: ExecutionDesk, job: RunningJob): Promise<HistoryEntry | null> {
  const { config, voice } = desk
  const { base, branch, project, ticket, workdir } = job
  if (!project.path) throw new Error("a ticket of code without a repository")
  if (config.runner.fetch) await fetch(project.path)
  try {
    const exclude = exclusions(config.runner.worktree_exclude)
    noteWorktree(desk, job, await addWorktree(project.path, workdir, { branch, base, exclude }))
  } catch (error) {
    if (!(error instanceof GitError)) throw error
    return desk.fail(ticket, { code: "worktree.residue", reason: voice.say("no-worktree"), detail: error.message })
  }
  const refused = await setUp(desk, job)
  if (refused) return refused
  try {
    if (await prepareAgentFiles(workdir)) desk.say(`    · ${CLAUDE_FILE} pointing to ${AGENTS_FILE}`)
  } catch (error) {
    if (!(error instanceof Error && "code" in error)) throw error
    journal.warning(`agent files not prepared in ${workdir}: ${error.message}`)
  }
  placeSkills(desk, job)
  return null
}

function noteWorktree({ say, voice }: ExecutionDesk, job: RunningJob, worktree: Worktree): void {
  if (worktree.cleared) say(`    · ${worktree.cleared}`)
  if (worktree.reused) {
    say(`    · ${voice.branchNote(worktree).replaceAll("`", "")}`)
    job.notes.push(voice.branchNote(worktree))
    job.reused = true
  }
  if (worktree.backup) {
    say(`    · interrupted worktree saved to ${worktree.backup}`)
    job.notes.push(voice.backupNote(worktree, job.base))
    job.backup = worktree.backup
  }
}

/** The project's setup command, run before the session: one that fails is a question, and costs no session. */
async function setUp(desk: ExecutionDesk, job: RunningJob): Promise<HistoryEntry | null> {
  const { config, masking, say, settings, voice } = desk
  const { project, ticket, workdir } = job
  const plan = planSetup(settings.setup(project.page_id), workdir)
  if (!plan) return null
  const minutes = config.runner.setup_timeout_minutes
  const log = beside(logOf(job), ".setup.log")
  say(`    · setup (${plan.source}): ${plan.shown}`)
  const ran = await runSetup(plan, { workdir, log, minutes, secrets: secretsFor(desk, job) })
  say(`    · setup ${ran.ok ? "done" : "failed"} in ${ran.seconds.toFixed(0)}s — ${log}`)
  if (ran.ok) {
    job.prepared = voice.say("setup-done", { command: plan.shown })
    return null
  }
  const ended = ran.timedOut ? `stopped after ${minutes} minutes` : `exit ${ran.code}`
  return desk.fail(ticket, {
    code: "worktree.setup-failed",
    reason: voice.say("setup-failed"),
    detail: `\`${plan.shown}\` — ${ended}\n\n\`\`\`\n${trim(masking.mask(ran.tail)) || "(no output)"}\n\`\`\``,
    blocked: true,
    question: voice.say("setup-question"),
    note: await keptWorktree(desk, job),
  })
}

// -- what is no branch to push -------------------------------------------------------

/** The plan of a ticket that asked for one first; null when it wrote none. */
async function planProposed(desk: ExecutionDesk, job: RunningJob, outcome: Outcome): Promise<HistoryEntry | null> {
  const plan = writtenPlan(outcome.answer)
  if (!plan || outcome.killed || outcome.overBudget) return null
  const { say, voice } = desk
  await dropWorktree(job)
  say("    · plan proposed — waiting for a yes before any code")
  return desk.fail(job.ticket, {
    code: "session.question",
    reason: voice.say("asked-something"),
    blocked: true,
    question: Question.parse({
      ask: voice.say("plan-ask"),
      mode: "yes-no",
      done: voice.say("plan-done"),
      why: voice.say("plan-why"),
      category: "question",
    }),
    note: `${voice.say("plan-heading")}\n\n${clippedPlan(plan)}`,
    outcome,
  })
}

/**
 * Work that ended well and left no commit. Often there was nothing to commit — the review
 * asked for no change, the work was in a service, the fix was there already — and the ticket
 * is delivered like a text. Otherwise somebody has to look.
 */
async function nothingCommitted(desk: ExecutionDesk, job: RunningJob, outcome: Outcome): Promise<HistoryEntry> {
  const { say, voice } = desk
  const { answer, summary } = outcome
  const { ticket } = job
  const text = reportIn(answer) || summary
  // What it left uncommitted is the only trace of it: its worktree stays.
  if (!(await isDirty(job.workdir))) {
    const reviewed = reviewBrief(desk, ticket) !== ""
    const [elsewhere, settled] = [isDoneElsewhere(answer), isSettled(summary)]
    await dropWorktree(job)
    if (reviewed) {
      say("    · nothing committed, the review needed no change — back to review")
      await answerReviews(desk, ticket, { answer, changed: false, why: summary })
      return deliverText(desk, job, outcome, text, { review: true, note: voice.say("already-settled") })
    }
    if (elsewhere) {
      say("    · nothing committed, the work was done outside the repository")
      return deliverText(desk, job, outcome, text, { note: voice.say("done-elsewhere") })
    }
    if (settled) {
      say("    · nothing committed, the change was already made — sent to review")
      return deliverText(desk, job, outcome, text, { review: true, note: voice.say("already-settled") })
    }
  }
  return desk.fail(ticket, {
    code: "session.no-commit",
    reason: voice.say("nothing-committed"),
    detail: summary,
    blocked: true,
    question: summary,
    note: desk.filed(job, outcome),
    outcome,
  })
}

// -- the branch ----------------------------------------------------------------------

async function checkedAndSent(desk: ExecutionDesk, job: RunningJob, given: Outcome): Promise<HistoryEntry> {
  const { push, rebase: replays, open_pull_request: opens } = desk.config.runner
  // Before it is read and tested: what is checked is what will be merged.
  const replayed = push && replays && (await replayedOnBase(desk, job))
  const reviewed = await selfReview(desk, job, given)
  const stopped = halted(desk, job, reviewed)
  if (stopped) return stopped
  const { ended, outcome } = await throughCi(desk, job, reviewed)
  if (ended) return ended
  const commits = await commitsAhead(job.workdir, job.base)
  const pictured = await takePreviews(desk, job)
  if (!push) return delivered(desk, job, outcome, commits, "")
  const refused =
    (await agentFilesRefused(desk, job, outcome)) ?? (await pushed(desk, job, outcome, job.reused || replayed))
  if (refused) return refused
  const url = opens ? await pullRequestFor(desk, job, outcome, commits) : ""
  if (url && pictured) await attachPreviews(desk, job, url)
  return delivered(desk, job, outcome, commits, url)
}

async function replayedOnBase(desk: ExecutionDesk, job: RunningJob): Promise<boolean> {
  const { board, config, say, voice } = desk
  const { base, project, ticket, workdir } = job
  if (!project.path) return false
  if (config.runner.fetch) await fetch(project.path)
  const start = (await hasRef(project.path, `origin/${base}`)) ? `origin/${base}` : base
  enter(board, ticket.id, "rebase", base)
  const was = await head(workdir)
  const failure = await rebase(workdir, start, settle)
  if (failure) {
    say(`    ! not replayed onto ${start}: ${failure}`)
    job.notes.push(voice.say("rebase-refused", { base: start, error: failure }))
    return false
  }
  if ((await head(workdir)) === was) return false
  say(`    · replayed onto ${start}`)
  job.notes.push(voice.say("rebased-onto", { base: start }))
  return true
}

/** The files of an agent's tools have no place in a repository: the branch that adds them stays here. */
async function agentFilesRefused(desk: ExecutionDesk, job: RunningJob, outcome: Outcome): Promise<HistoryEntry | null> {
  const { say, voice } = desk
  const found = await committedAgentFiles(job.workdir, job.base)
  if (found.length === 0) return null
  say(`    · agent files committed, not pushed: ${found.join(", ")}`)
  const paths = found.map((path) => `\`${path}\``).join(", ")
  const question = voice.say("agent-files-detail", { paths, branch: job.branch })
  return desk.fail(job.ticket, {
    code: "merge.agent-files",
    reason: voice.say("agent-files-refused"),
    detail: found.join("\n"),
    blocked: true,
    question,
    note: desk.filed(job, outcome, question),
    outcome,
  })
}

async function pushed(desk: ExecutionDesk, job: RunningJob, outcome: Outcome, replayed: boolean): Promise<HistoryEntry | null> {
  const { github, voice } = desk
  const { branch, ticket, workdir } = job
  const { err, ok, out } = await pushBranch(github, workdir, branch, { replayed })
  if (ok) return null
  const detail = err || out
  // The work is committed and waits: the next pass carries on, and nobody is told of a failure.
  if (isNetworkError(detail) && !(await desk.reachable())) throw new Unreachable(`git push: ${detail}`)
  return desk.fail(ticket, {
    code: "merge.push-refused",
    reason: voice.say("push-refused"),
    detail,
    note: desk.filed(job, outcome, voice.say("push-refused-detail", { branch })),
    outcome,
  })
}

async function pullRequestFor(desk: ExecutionDesk, job: RunningJob, outcome: Outcome, commits: number): Promise<string> {
  const { config, github, ledger, say, voice } = desk
  const { base, notes, review, subtype, ticket, workdir } = job
  const summary = review ? `${outcome.summary}\n\n${review}` : outcome.summary
  const body = voice.pullRequestBody(summary, ledger.page(ticket.id).url, outcome.session, commits)
  const title = titledBySubtype(subtype, titleOf(ticket))
  try {
    return await openPullRequest(github, workdir, { title, body, base, signed: config.claude.attribution })
  } catch (error) {
    if (!(error instanceof GitError)) throw error
    say(`    ! pull request not opened: ${error.message}`)
    notes.push(voice.say("no-pull-request-opened", { error: error.message }))
    return ""
  }
}

// -- the end -------------------------------------------------------------------------

/** How far the ticket went once its branch is out. */
interface Sent {
  url: string
  commits: number
  /** What validates it without anybody looking, "" when somebody does. */
  forced: string
  merge: Forced
  merged: boolean
}

async function delivered(
  desk: ExecutionDesk,
  job: RunningJob,
  given: Outcome,
  commits: number,
  url: string,
): Promise<HistoryEntry> {
  const { ticket } = job
  await answerReviews(desk, ticket, { answer: given.answer, changed: true })
  const { outcome, result } = await rendered(desk, job, given, url)
  const { forced, merge } = await mergedIfForced(desk, job, url)
  const sent: Sent = { url, commits, forced, merge, merged: forced !== "" && !merge.refusal }
  await dropWorktree(job)
  await moved(desk, job, outcome, sent)
  told(desk, job, outcome, sent, result)
  return entry(job, outcome, {
    branch: job.branch,
    pull_request: url,
    ...(sent.merged && { merged: url }),
    ...(forced && { forced: "code", refused: merge.refusal }),
    ...(merge.later && { postponed: true }),
    commits,
  })
}

/** What it delivers, in the words of its session and with the files it touched, written on the ticket. */
async function rendered(desk: ExecutionDesk, job: RunningJob, outcome: Outcome, url: string) {
  const { journals, say, voice } = desk
  const { result } = extractResult(outcome.answer)
  if (result) {
    const said = { files: voice.say("result-files"), diff: voice.say("result-diff") }
    const text = trim(`${result}\n\n${codeAppendix(await diffStat(job.workdir, job.base), url, said)}`)
    writeResult(desk, job.ticket, text)
    return { outcome, result: text }
  }
  say(`    ! ${titleOf(job.ticket)}: no result rendered`)
  const caveats = [...outcome.caveats, voice.say("no-result")]
  const open = journals.get(job.ticket.id)
  if (open) open.caveats = caveats
  return { outcome: { ...outcome, caveats }, result: "" }
}

const NOT_ASKED: Forced = { refusal: "", later: false }

async function mergedIfForced(desk: ExecutionDesk, job: RunningJob, url: string): Promise<Pick<Sent, "forced" | "merge">> {
  const forced = url ? forcedBy(desk, "code", job.project, job.ticket) : ""
  if (!forced) return { forced, merge: NOT_ASKED }
  if (desk.isPaused()) {
    desk.say(`    · ${forced} — Ponos is paused, the merge waits for the resume`)
    return { forced, merge: { refusal: desk.voice.say("runner-paused"), later: true } }
  }
  desk.say(`    · ${forced}`)
  return { forced, merge: await forceMerge(desk, job, url) }
}

const refusalSaid = ({ voice }: ExecutionDesk, { later, refusal }: Forced): string =>
  later ? voice.say("forced-merge-postponed", { reason: refusal }) : voice.say("forced-merge-refused", { error: refusal })

async function moved(desk: ExecutionDesk, job: RunningJob, outcome: Outcome, { merge, merged, url }: Sent): Promise<void> {
  const { agentLabel, board, github, voice } = desk
  const status = merge.later ? STATUS.validated : url && !merged ? STATUS.review : STATUS.done
  const values: TicketValues = {
    status,
    agent: agentLabel,
    session: desk.sessionValue(outcome.session, job.sessionHome || (job.project.path ?? "")),
    ...measures(outcome),
  }
  if (url) values.pull_request = url
  if (merge.refusal) {
    const card = merge.later
      ? refusalSaid(desk, merge)
      : voice.say("forced-merge-refused-card", { error: merge.refusal })
    values.progress = voice.brief(card)
  }
  desk.set(job.ticket, values)
  if (status === STATUS.review) reviewing(board, job.ticket.id, await pullRequestHead(github, url))
}

function told(desk: ExecutionDesk, job: RunningJob, outcome: Outcome, sent: Sent, result: string): void {
  const { config, say, voice } = desk
  const { branch, notes, project, ticket } = job
  const { commits, forced, merge, merged, url } = sent
  const { caveats, cost, seconds, summary } = outcome
  const facts = [
    voice.pullRequest(url) || voice.say("on-branch", { branch }),
    ...(merged ? [voice.say("merged-with", { method: config.runner.merge_method })] : []),
    voice.count(commits, "commit"),
    ...voice.spent(seconds, cost),
  ]
  const verdict = merged ? "merged" : merge.later ? "waiting" : "review"
  const brief = voice.brief(summary)
  const lines = [forced, merge.refusal && voice.brief(refusalSaid(desk, merge))]
  const more = [...voice.caveats(caveats), ...lines, ...notes.map((note) => voice.brief(note))]
  desk.comment(ticket, voice.report(voice.verdict(verdict, ...facts), brief, url, ...more))
  const ending = merged ? " merged, moved to done" : merge.later ? " not merged yet, moved to validated" : ""
  say(`    ✓ ${titleOf(ticket)} — ${url || branch}${ending}`)
  const body = voice.report(voice.facts(...facts), brief, url, ...lines)
  tell(desk, ticket, { event: "done", verdict, body, project: project.name, summary, pullRequest: url, result })
}
