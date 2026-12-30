/**
 * A ticket's session from its prompt to its outcome, with the ways it is given another chance
 * — `execution.py`.
 *
 * One whose conversation is gone starts over; one killed from outside is picked up once,
 * after a pause; one that stopped without its report is asked for it once. Every try goes in
 * the same run of the journal, and what they cost is added up.
 */

import { setTimeout as pause } from "node:timers/promises"

import {
  describeEvent,
  isCode,
  knownEffort,
  PLANNING_MODE,
  proposedMemory,
  sessionModel,
  shortId,
  STATUS,
  type StreamEvent,
  titleOf,
} from "@ponos/core"
import { isFiled } from "@ponos/core/agent"
import {
  enter,
  forgetFork,
  forgetNetworkRetries,
  getTicket,
  logFile,
  Run,
  stateDir,
  writtenUp,
  wroteUp,
} from "@ponos/db"

import { commitsAhead, isDirty } from "../git/repository.ts"
import { log as journal } from "../log.ts"
import { Live } from "../progress.ts"
import { carryOn, forkPrompt, writeUp } from "../prompts/reminders.ts"
import { providerEnvironment } from "../provider.ts"
import type { OpenRun } from "../reports/desk.ts"
import { holdCredits } from "../reports/credits.ts"
import { oomKilled, signalName } from "../resources.ts"
import { closeCaptures } from "../review.ts"
import { isConcluded, isLost, isSignalled } from "../session/ending.ts"
import { newSession } from "../session/launch.ts"
import type { Outcome } from "../session/outcome.ts"
import { paid, type Paying } from "../session/paid.ts"
import { relocate } from "../session/transcripts.ts"
import { stopRequested } from "../stopping.ts"
import { answerIn } from "./answer.ts"
import { takeBackKey, withConsole } from "./console-key.ts"
import type { Browsing, ExecutionDesk, RunningJob } from "./desk.ts"
import { beside, githubFor, guardFor, secretsFor, serversFor, tellGuard } from "./given.ts"
import { jobRecord } from "./record.ts"
import { toldTo } from "./told.ts"

export interface Asked {
  /** The ticket's own work: its sub-type, its plan and its captures are told. */
  own?: boolean
  phase?: string
  detail?: string
}

/** One try of a session, as the next one starts from it. */
interface Try {
  text: string
  log: string
  model: string
  run: Run
  browsing: Browsing
  onEvent: (event: StreamEvent) => void
}

/** Two sessions of one ticket, as the outcome of the second. */
export function added(first: Outcome, then: Outcome): Outcome {
  return {
    ...then,
    cost: first.cost + then.cost,
    seconds: first.seconds + then.seconds,
    turns: first.turns + then.turns,
  }
}

/** Where the session's log goes when its job drew none. */
export const logOf = ({ log, ticket }: RunningJob): string => log || logFile(stateDir(), shortId(ticket.id))

export const modelFor = ({ config }: ExecutionDesk, { agent, model }: RunningJob): string =>
  sessionModel(model, agent.model, config.runner.model)

/** Run it, and file away what it learned. Throws `NotStarted` when it could not begin. */
export async function runSession(
  desk: ExecutionDesk,
  job: RunningJob,
  template: string,
  { own = false, phase = "session", detail = "" }: Asked = {},
): Promise<Outcome> {
  const { board, config, dryRun, ledger, say } = desk
  const { ticket } = job
  enter(board, ticket.id, phase, detail)
  job.secrets = secretsFor(desk, job)
  // A session taken back goes on with the share its prompt told it.
  if (!job.adopted || !job.workers) job.workers = desk.workers()
  const log = logOf(job)
  const browsing = serversFor(desk, job, log)
  const text = toldTo(desk, job, template, { own, browsing })
  const model = modelFor(desk, job)
  const open = openRun(desk, job, log, model)
  const { run } = open
  const live =
    dryRun || !config.runner.progress
      ? null
      : new Live({
          publish: (progress) => ledger.change(ticket.id, { progress }),
          interval: config.runner.progress_interval_seconds,
          say,
        })
  const onEvent = both(run, live)
  let outcome: Outcome
  try {
    outcome = await launched(desk, job, { text, log, model, run, browsing, onEvent })
  } finally {
    live?.close()
  }
  Object.assign(open, { answer: outcome.answer, summary: outcome.summary, caveats: outcome.caveats })
  file(desk, job, outcome)
  holdCredits(desk, outcome)
  if (!outcome.network && !dryRun) forgetNetworkRetries(board, ticket.id)
  propose(desk, job, outcome)
  return outcome
}

/** The journal keeps every step, the card its last line; one that throws costs the other nothing. */
function both(run: Run, live: Live | null): (event: StreamEvent) => void {
  let shown = live
  return (event) => {
    try {
      shown?.event(event)
    } catch (error) {
      journal.error(`live report dropped: ${String(error)}`)
      shown = null
    }
    run.event(event)
  }
}

/** The run its ticket writes in: a new one, or that of the session taken back. */
function openRun(desk: ExecutionDesk, job: RunningJob, log: string, model: string): OpenRun & { run: Run } {
  const { board, dryRun, journals, say } = desk
  const { agent, chosen, effort, escalated, fork, project, session, subtype, ticket } = job
  const options = { describe: describeEvent, say }
  let run = job.adopted && job.run !== null ? Run.resume(board, job.run, options) : null
  if (!run?.open) {
    run = Run.start(
      board,
      {
        ticket: ticket.id,
        title: titleOf(ticket),
        kind: job.kind || (isCode(project) ? "code" : "document"),
        project: project.name,
        agent: agent.name,
        subtype, session, log, model, effort, chosen, escalated,
        parent: fork?.run ?? null,
        parent_position: fork?.position ?? null,
      },
      options,
    )
    if (fork && !dryRun) forgetFork(board, ticket.id)
  }
  job.run = run.id
  const open = { run, answer: "", summary: "", caveats: [] }
  journals.set(ticket.id, open)
  return open
}

async function launched(desk: ExecutionDesk, job: RunningJob, first: Try): Promise<Outcome> {
  let last = first
  const carried = job.resume || job.fork !== null
  let outcome = await played(desk, job, last)
  if (carried && isLost(outcome)) {
    desk.say("    ↻ that session could not be picked up — starting a new one")
    Object.assign(job, { session: newSession(), resume: false })
    last = again(job, last)
    outcome = added(outcome, await played(desk, job, last))
  }
  const died = await whyDied(desk, outcome)
  if (died) outcome = await relaunched(desk, job, last, outcome, died)
  return (await lacksReport(desk, job, outcome)) ? writtenDown(desk, job, last, outcome) : outcome
}

/** The next try, in the same run and a log of its own. */
function again({ session: id }: RunningJob, last: Try): Try {
  const log = beside(last.log, "-again.jsonl")
  last.run.again(id, log)
  return { ...last, log }
}

/** What killed a session from outside, "" when nothing did: a signal, or a cut of the network. */
async function whyDied(desk: ExecutionDesk, outcome: Outcome): Promise<string> {
  const { voice } = desk
  if (isSignalled(outcome)) {
    const why = voice.say("killed-signal", { signal: signalName(outcome.code) })
    const line = await oomKilled()
    return line ? `${why} ; ${voice.say("killed-oom", { line })}` : why
  }
  const { blocked, exhausted, ok, resulted, stopped, timedOut } = outcome
  const ended = ok || blocked || stopped || timedOut || exhausted || resulted || isLost(outcome)
  return ended || (await desk.reachable()) ? "" : voice.say("killed-network")
}

/** Picked up once: what killed it may be over, and what it had done is in its conversation. */
async function relaunched(desk: ExecutionDesk, job: RunningJob, last: Try, outcome: Outcome, why: string): Promise<Outcome> {
  const { board, config, say, voice } = desk
  const delay = config.runner.relaunch_delay_seconds
  say(`    ↻ session killed (${why}) — one more try in ${delay}s if the network answers`)
  await pause(delay * 1000)
  const asked = stopRequested(job.ticket.id)
  if (asked) {
    say(`    · not tried again: ${asked} asked during the pause`)
    return { ...outcome, stopped: true }
  }
  const status = getTicket(board, job.ticket.id)?.status
  if (status !== STATUS.running) {
    say(`    · not tried again: moved to ${status ?? "the trash"} during the pause`)
    return { ...outcome, killed: why }
  }
  if (!(await desk.reachable())) return { ...outcome, killed: `${why} ; ${voice.say("killed-network")}` }
  job.resume = isFiled(job.session)
  const next = await played(desk, job, again(job, last))
  return added(outcome, { ...next, killed: await whyDied(desk, next) })
}

/** What every session of the ticket's own conversation is started with. */
async function terms(desk: ExecutionDesk, job: RunningJob, model: string): Promise<Omit<Paying, "prompt" | "log">> {
  const { runner, budget } = desk.config
  return {
    cwd: job.workdir,
    model,
    effort: knownEffort(job.effort),
    permissionMode: runner.permission_mode,
    timeoutMinutes: runner.timeout_minutes,
    maxBudget: budget.per_ticket_usd,
    environment: { ...job.secrets, ...providerEnvironment(desk.config, model), ...(await githubFor(desk, job)) },
    workers: job.workers,
  }
}

async function played(desk: ExecutionDesk, job: RunningJob, { browsing, log, model, onEvent, run, text }: Try): Promise<Outcome> {
  const { say, voice } = desk
  const { adopted, fork } = job
  // Said once: a second try is of the session this one opened.
  Object.assign(job, { fork: null, adopted: null })
  let [opening, prompt] = ["Claude session", text]
  if (adopted) opening = "following session"
  else if (fork) {
    opening = `branching session ${fork.session} at step ${fork.position} into`
    prompt = forkPrompt(fork.message, voice.instruction())
  } else if (job.resume) {
    opening = "picking session"
    prompt = carryOn(voice.instruction())
  }
  const as = [model, job.effort && `effort ${job.effort}`].filter(Boolean).map((one) => ` · ${one}`)
  say(`    ${opening} ${job.session}${as.join("")} → ${log}`)
  // The rules of a session taken back are those it reads already, and their journal with them.
  const guard = adopted ? "" : await guardFor(desk, job, log)
  const { chrome } = browsing
  const start = async ({ mcpConfig = "", told = "" }: { mcpConfig?: string; told?: string }) =>
    paid(desk, job.ticket.id, {
      ...(await terms(desk, job, model)),
      // Said to one picked up too: the runner that opened it may have had no console to give.
      prompt: [prompt, told].filter(Boolean).join("\n\n"),
      log, guard, onEvent, fork, adopted,
      ...(chrome !== undefined && { chrome }),
      ...(mcpConfig && { mcpConfig }),
      ...(job.planning === "propose" && { permissionMode: PLANNING_MODE }),
      session: job.session,
      resume: job.resume,
      record: job.adoptable ? jobRecord(job) : "",
    })
  // One taken back holds the key it was started with.
  const outcome = adopted
    ? await start({}).finally(() => takeBackKey(desk, adopted))
    : await withConsole(desk, job, { log, servers: browsing.mcpConfig }, start)
  closeCaptures(job.workdir)
  tellGuard(desk, adopted ? beside(adopted.log, ".guards.json") : guard, run)
  return outcome
}

/** The ticket's session picked up on something found after it: a red CI, a report it owes. */
export async function pickedUp(
  desk: ExecutionDesk,
  job: RunningJob,
  outcome: Outcome,
  asked: Pick<Paying, "prompt" | "log" | "onEvent"> & Partial<Paying>,
): Promise<Outcome> {
  const common = await terms(desk, job, modelFor(desk, job))
  const { session } = outcome
  return withConsole(desk, { session, ticket: job.ticket }, { log: asked.log, servers: asked.mcpConfig }, ({ mcpConfig }) =>
    paid(desk, job.ticket.id, { ...common, session, resume: true, ...asked, ...(mcpConfig && { mcpConfig }) }),
  )
}

/** Did it end well with nothing to show, and nothing said? Asked once per ticket. */
async function lacksReport({ board, say }: ExecutionDesk, job: RunningJob, outcome: Outcome): Promise<boolean> {
  if (!outcome.ok) return false
  const { base, project, ticket, workdir } = job
  if (!isCode(project)) {
    if (answerIn(workdir)) return false
  } else if (isConcluded(outcome) || (await commitsAhead(workdir, base)) > 0 || (await isDirty(workdir))) return false
  if (!writtenUp(board, ticket.id)) return true
  say("    · stopped without its report, and was already asked for one once")
  return false
}

async function writtenDown(desk: ExecutionDesk, job: RunningJob, last: Try, outcome: Outcome): Promise<Outcome> {
  const { chrome, mcpConfig } = last.browsing
  wroteUp(desk.board, job.ticket.id)
  desk.say(`    ↻ stopped without its report — asking session ${outcome.session} for it`)
  const log = beside(last.log, "-report.jsonl")
  const guard = await guardFor(desk, job, log)
  const asked = await pickedUp(desk, job, outcome, {
    prompt: writeUp(isCode(job.project) ? "" : job.workdir, desk.voice.instruction()),
    log,
    guard,
    onEvent: last.onEvent,
    ...(chrome !== undefined && { chrome }),
    ...(mcpConfig && { mcpConfig }),
  })
  closeCaptures(job.workdir)
  tellGuard(desk, guard, last.run)
  return isLost(asked) ? outcome : added(outcome, asked)
}

/** Its conversation filed under the project's clone, where `claude --resume` is typed. */
function file({ config, say }: ExecutionDesk, job: RunningJob, { session: id }: Outcome): void {
  if (!config.runner.attach_sessions) return
  const home = job.project.path ?? config.runner.workspace_root
  if (!relocate(id, home)) return
  job.sessionHome = home
  say(`    session filed under ${home}`)
}

/** What it says it learned: proposed, for somebody to keep or drop. */
function propose({ dryRun, memories, notes, say }: ExecutionDesk, job: RunningJob, outcome: Outcome): void {
  if (!outcome.ok || dryRun) return
  const { name, page_id: page } = job.project
  const { lesson } = outcome
  if (lesson && job.comments.length > 0 && notes.propose(page, name, lesson)) {
    say(`    · lesson proposed for ${name}: ${lesson}`)
  }
  for (const line of outcome.memories) {
    const read = proposedMemory(line)
    if (!read) continue
    const { fact: text, kind } = read
    const scope = read.scope === "project" ? page : ""
    if (memories.propose({ text, kind, scope, source: "ticket", ref: job.ticket.id })) say(`    · memory proposed: ${text}`)
  }
}
