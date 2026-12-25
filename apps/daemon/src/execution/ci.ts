/**
 * The project's CI run on this machine before the branch is pushed, and its session picked up
 * on what fails — `execution.py`.
 */

import { docker } from "@ponos/core/agent"
import { enter, type HistoryEntry } from "@ponos/db"

import type { Ran } from "../command.ts"
import { head } from "../git/repository.ts"
import { ciName, cleanCi, type CiPlan, inCiPlace, planCi, runCi } from "../local-ci.ts"
import { redCi } from "../prompts/reminders.ts"
import type { CiSaid } from "../review.ts"
import type { Outcome } from "../session/outcome.ts"
import { relocate } from "../session/transcripts.ts"
import type { CiState, ExecutionDesk, RunningJob } from "./desk.ts"
import { beside } from "./given.ts"
import { codeStopped, keptWorktree } from "./kept.ts"
import { added, logOf, pickedUp } from "./session.ts"

/** What runs for that ticket, settled once: `job.ci`. */
async function planned(desk: ExecutionDesk, job: RunningJob): Promise<CiState> {
  job.ci ??= await settled(desk, job)
  return job.ci
}

async function settled(desk: ExecutionDesk, job: RunningJob): Promise<CiState> {
  const { config, say, settings, voice } = desk
  const { command, enabled } = settings.localCi(job.project.page_id)
  if (!(enabled ?? config.runner.local_ci)) return { plan: null, why: "local CI is off for this project" }
  if (!(await docker()).running) {
    say("    · local CI skipped: Docker does not answer here")
    return { plan: null, why: "Docker does not answer on this machine" }
  }
  const plan = planCi(command, job.workdir, job.ticket.id)
  if (plan) return { plan, why: "" }
  say("    · local CI skipped: no command declared, and no act to run workflows")
  job.notes.push(voice.say("local-ci-none"))
  return { plan, why: "the project declares no CI command, and there is no `act` for its workflows" }
}

/** Run once for whoever reads the branch, green or red; the push reads it again if nothing moved. */
export async function ciBeforeReview(desk: ExecutionDesk, job: RunningJob): Promise<CiSaid> {
  const state = await planned(desk, job)
  const { plan, why } = state
  if (!plan) return { ran: false, why }
  const at = await head(job.workdir)
  const ran = await run(desk, job, plan, beside(logOf(job), "-ci-0.log"))
  Object.assign(state, { ran, head: at })
  const { code, ok, seconds, tail, timedOut } = ran
  return { ran: true, command: plan.shown, code, ok, seconds, tail, timedOut }
}

/** The outcome once the CI is green, or the end of the ticket when it stays red. */
export async function throughCi(
  desk: ExecutionDesk,
  job: RunningJob,
  given: Outcome,
): Promise<{ outcome: Outcome; ended?: HistoryEntry }> {
  const state = await planned(desk, job)
  const { plan } = state
  if (!plan) return { outcome: given }
  const { config, voice } = desk
  const attempts = config.runner.local_ci_attempts
  let outcome = given
  let ran = state.ran && state.head === (await head(job.workdir)) ? state.ran : null
  for (let attempt = 1; ; attempt += 1) {
    ran ??= await run(desk, job, plan, beside(logOf(job), `-ci-${attempt}.log`))
    if (ran.ok) {
      job.notes.push(attempt === 1 ? voice.say("local-ci-ok") : voice.say("local-ci-fixed", { count: attempt }))
      return { outcome }
    }
    if (attempt >= attempts) break
    outcome = await fixed(desk, job, outcome, { command: plan.shown, output: ran.tail, attempt, attempts })
    if (!outcome.ok) return { outcome, ended: await codeStopped(desk, job, outcome) }
    ran = null
  }
  const [command, minutes] = [plan.shown, config.runner.timeout_minutes]
  const ended = desk.fail(job.ticket, {
    code: "merge.local-ci-failed",
    reason: voice.say("local-ci-failed", { count: attempts }),
    detail: ran.timedOut
      ? voice.say("local-ci-timed-out", { command, minutes })
      : voice.say("local-ci-detail", { command, code: ran.code }),
    blocked: true,
    question: voice.say("local-ci-question", { command, count: attempts }),
    note: desk.filed(job, outcome, await keptWorktree(desk, job)),
    outcome,
  })
  return { outcome, ended }
}

/** A few at a time over the whole machine, and nothing of it left behind. */
async function run(desk: ExecutionDesk, job: RunningJob, plan: CiPlan, log: string): Promise<Ran> {
  const { board, config, say } = desk
  const { local_ci_concurrent: places, timeout_minutes: minutes } = config.runner
  const name = ciName(job.ticket.id)
  enter(board, job.ticket.id, "local-ci", plan.shown)
  const work = async () => {
    say(`    · local CI: ${plan.shown} → ${log}`)
    try {
      return await runCi(plan, { workdir: job.workdir, name, log, minutes, secrets: job.secrets })
    } finally {
      const removed = await cleanCi(name)
      if (removed) say(`    · local CI: ${removed} container(s), network(s) or volume(s) removed`)
    }
  }
  const waiting = () => say(`    · local CI waiting for a place (${places} at a time)`)
  const ran = await inCiPlace(places, work, { waiting })
  const exit = ran.ok ? "" : ` (exit ${ran.code})`
  say(`    · local CI ${ran.ok ? "green" : "red"} in ${ran.seconds.toFixed(0)}s${exit}`)
  return ran
}

/** The session that wrote the code, handed what failed; its first report stays the ticket's. */
async function fixed(
  desk: ExecutionDesk,
  job: RunningJob,
  outcome: Outcome,
  red: Parameters<typeof redCi>[0],
): Promise<Outcome> {
  const { board, journals, masking, say, voice } = desk
  say(`    ↻ local CI red — asking session ${outcome.session} to fix it`)
  enter(board, job.ticket.id, "repair", red.command)
  // Filed under the project once it ended, and looked for beside the worktree it is resumed in.
  relocate(outcome.session, job.workdir)
  const open = journals.get(job.ticket.id)?.run
  const next = await pickedUp(desk, job, outcome, {
    prompt: redCi({ ...red, output: masking.mask(red.output) }, voice.instruction()),
    log: beside(logOf(job), `-fix-${red.attempt}.jsonl`),
    onEvent: open && ((event) => open.event(event)),
  })
  if (job.sessionHome) relocate(outcome.session, job.sessionHome)
  return {
    ...added(outcome, next),
    ...(next.ok && { summary: outcome.summary, answer: outcome.answer }),
    caveats: [...outcome.caveats, ...next.caveats],
  }
}
