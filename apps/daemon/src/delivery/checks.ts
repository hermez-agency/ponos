/**
 * A pull request's CI, read for what it says about *this* pull request — `delivery.py`.
 *
 * Red is not one thing. A flaky test goes green when it is run again, so the failed jobs are,
 * once. A check red on the newest commit of the base too was inherited, not caused. A job
 * GitHub never started says nothing of the code. What is left is red here and only here, and
 * most often a line: a session is sent after it, once per commit.
 */

import { firstLine, shortId } from "@ponos/core"
import { enter, forgetMending, logFile, mended, mending, stateDir, type TicketRecord } from "@ponos/db"
import { randomUUID } from "node:crypto"

import { isBilling } from "../ci.ts"
import { pushLeased } from "../git/push.ts"
import { rebasing } from "../git/rebase.ts"
import { head, isDirty } from "../git/repository.ts"
import {
  failedLog,
  failingChecks,
  failingOn,
  rerunFailedChecks,
  unstartedChecks,
  type Verdict,
  waitForChecks,
} from "../github/checks.ts"
import { commentPullRequest, pullRequestBody } from "../github/pull-requests.ts"
import { type Job, NotStarted, type Outcome } from "../session/outcome.ts"
import { billingHeld } from "./billing.ts"
import { addCost } from "./cost.ts"
import type { DeliveryDesk } from "./desk.ts"
import { quoted, reviewedAgain } from "./endings.ts"
import { reportOf } from "./report.ts"

export interface Checked {
  state: Verdict | "base-red" | "billing" | "unstarted"
  /** The sentence that says it. */
  said: string
}

export type CheckedJob = Pick<Job, "ticket" | "workdir" | "base">

/** Wait for the checks, and tell what a red one is. */
export async function checked(desk: DeliveryDesk, { ticket, workdir, base }: CheckedJob, url: string): Promise<Checked> {
  const { github, voice } = desk
  const wait = () => waitForChecks(github, url, { worktree: workdir, minutes: desk.config.runner.checks_timeout_minutes })
  enter(desk.board, ticket.id, "checks", url)
  const first = await wait()
  if (first !== "failed") return { state: first, said: voice.say(`checks-${first}`) }
  let failing = await failingChecks(github, url)
  const unstarted = await unstartedChecks(github, url)
  if (unstarted) {
    desk.say(`    · checks never started — ${unstarted}`)
    if (isBilling(unstarted)) return { state: "billing", said: billingHeld(desk, ticket, url, unstarted) }
    return { state: "unstarted", said: voice.say("checks-unstarted", { reason: unstarted }) }
  }
  if (await rerunFailedChecks(github, url)) {
    desk.say(`    · checks red (${failing.join(", ") || "?"}) — run again once`)
    const second = await wait()
    if (second === "passed") return { state: second, said: voice.say("checks-flaky", { names: quoted(failing) || "?" }) }
    if (second !== "failed") return { state: second, said: voice.say(`checks-${second}`) }
    const again = await failingChecks(github, url)
    if (again.length > 0) failing = again
  }
  if (failing.length === 0) return { state: "failed", said: voice.say("checks-failed") }
  const inherited = await failingOn(github, url, base)
  const names = quoted(failing)
  if (failing.every((name) => inherited.includes(name))) {
    desk.say(`    · ${failing.join(", ")} red on ${base} too — not this pull request's`)
    return { state: "base-red", said: voice.say("checks-base-red", { names, base }) }
  }
  return { state: "failed", said: voice.say("checks-failed-on", { names, base }) }
}

export interface Mended extends Checked {
  /** The session that was sent, for its cost and its credit; null when there was none. */
  outcome: Outcome | null
}

/**
 * A pull request red by its own fault: a session reads the log and tries once, on its very
 * branch. The commit it starts from is written down before it starts, and so is the one it
 * pushes: the same red never costs two sessions, whatever happens next.
 */
export async function mend(desk: DeliveryDesk, job: Job, url: string, red: string): Promise<Mended> {
  const { board, github, voice } = desk
  const { ticket, workdir } = job
  const stopped = (outcome: Outcome | null, ...said: string[]): Mended => ({
    state: "failed",
    said: voice.paragraphs(red, ...said),
    outcome,
  })
  const was = await head(workdir)
  if (!was || mended(board, ticket.id, was)) return stopped(null)
  const failing = await failingChecks(github, url)
  const names = quoted(failing) || "?"
  mending(board, ticket.id, was)
  desk.say(`    ↻ checks red (${failing.join(", ") || "?"}) — sending a session after them`)
  const repairing: Job = {
    ...job,
    body: await repairBrief(desk, ticket, url, failing),
    session: randomUUID(),
    log: logFile(stateDir(), `${shortId(ticket.id)}-repair`),
  }
  let outcome: Outcome
  try {
    outcome = await desk.runSession(repairing, "repair", url)
  } catch (error) {
    if (!(error instanceof NotStarted)) throw error
    desk.say(`    ! the repair could not start: ${firstLine(error)}`)
    return stopped(null)
  }
  addCost(desk, ticket, outcome)
  if (desk.outOfCredit(outcome)) {
    forgetMending(board, ticket.id, was)
    return stopped(outcome)
  }
  const told = reportOf(outcome.answer)
  if (!outcome.ok) return stopped(outcome, voice.say("repair-blocked", { names }), outcome.summary, told)
  if ((await rebasing(workdir)) || (await isDirty(workdir))) return stopped(outcome, told, voice.say("repair-unfinished"))
  const fixed = await head(workdir)
  if (!fixed || fixed === was) return stopped(outcome, voice.say("repair-nothing", { names }), told)
  mending(board, ticket.id, fixed)
  const failure = await pushLeased(github, workdir, job.branch, was)
  if (failure) return stopped(outcome, told, voice.say("repair-push-refused", { error: failure }))
  await reviewedAgain(desk, ticket, url)
  const pushed = voice.say("repair-fixed", { names })
  await commentPullRequest(github, url, `Ponos — ${voice.paragraphs(pushed, told)}`)
  const again = await checked(desk, job, url)
  const verdict = again.state === "failed" ? voice.paragraphs(voice.say("repair-still-red"), again.said) : again.said
  return { state: again.state, said: voice.paragraphs(pushed, told, verdict), outcome }
}

/** Everything the repairing session is told, under the ticket's own text. */
async function repairBrief(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  url: string,
  failing: readonly string[],
): Promise<string> {
  const log = await failedLog(desk.github, url)
  return [
    desk.bodyOf(ticket).trim(),
    `# The pull request — ${url}`,
    (await pullRequestBody(desk.github, url)).trim() || "(no description)",
    "# The checks that fail on it, and not on the base",
    failing.map((name) => `- \`${name}\``).join("\n") || "(gh did not name them)",
    "# The end of the failed jobs' log",
    log ? `\`\`\`\n${log}\n\`\`\`` : "(gh could not read the log: open the runs)",
  ]
    .filter(Boolean)
    .join("\n\n")
}
