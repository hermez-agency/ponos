/**
 * A validated pull request, taken to its merge — `delivery.py`.
 *
 * A merge is two `gh` calls, done where the column is read. GitHub refusing it for being
 * behind is about the branch and not the work: it is replayed onto its base, pushed on a
 * lease, and asked again. A conflict, or checks red here and only here, need a session, and
 * are handed to whoever has a place for one.
 */

import { existsSync } from "node:fs"
import { join } from "node:path"

import { type Project, shortId } from "@ponos/core"
import { resolvesConflicts } from "@ponos/core/agent"
import {
  forgetRebases,
  type HistoryEntry,
  keepRework,
  mended,
  rebaseCount,
  reviewedHead,
  reviewing,
  stateDir,
  type TicketRecord,
} from "@ponos/db"

import { settle } from "../generated.ts"
import { isConflict } from "../git/rebase.ts"
import { replayPushed } from "../git/replay.ts"
import type { GitError } from "../git/repository.ts"
import { ChecksNotGreen } from "../github/checks.ts"
import {
  type Blocker,
  isBehind,
  mergeBlocker,
  pullRequestBranches,
  pullRequestHead,
  pullRequestState,
} from "../github/pull-requests.ts"
import { waitsForBilling } from "./billing.ts"
import type { DeliveryDesk } from "./desk.ts"
import {
  cleared,
  countReplay,
  forgiveReplays,
  merged,
  MOST_REBASES,
  movingBase,
  refusalOf,
  refused,
  reviewedAgain,
} from "./endings.ts"
import { waitsForBase } from "./red-base.ts"

/** A validated ticket that needs a session of its own. */
export interface Errands {
  ticket: TicketRecord
  project: Project
}

/** What GitHub would have said, for a pull request it calls so before a merge is asked. */
const REFUSALS: Readonly<Record<Blocker, string>> = {
  CONFLICTING: "Pull Request has merge conflicts",
  BEHIND: "the head branch is not up to date with the base branch",
}

/**
 * Merge it, and take the ticket to done. What a session has to settle first goes on `errands`;
 * null for a ticket that stays validated.
 */
export async function merge(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  url: string,
  errands: Errands[],
): Promise<HistoryEntry | null> {
  const { board, github, voice } = desk
  const { runner } = desk.config
  // Validated: the CI retries of its review are over, whatever comes next.
  keepRework(board, ticket.id, { count: 0, baseSaid: false })
  const state = await pullRequestState(github, url)
  if (!state) {
    desk.say(`  · ${ticket.title} — GitHub did not answer about ${url}, left validated`)
    return null
  }
  if (state === "CLOSED") {
    forgetRebases(board, ticket.id)
    return desk.fail(ticket, {
      code: "merge.pr-closed",
      reason: voice.say("pull-request-closed"),
      detail: voice.say("pull-request-closed-detail", { url }),
      blocked: true,
      question: voice.say("pull-request-closed-question", { url }),
    })
  }
  if (state === "MERGED") return merged(desk, ticket, url, { facts: [voice.say("merged-before")] })
  const moved = await movedSinceReview(desk, ticket, url)
  if (moved) return moved
  if ((await waitsForBase(desk, ticket, url)) || (await waitsForBilling(desk, ticket, url))) return null
  return desk.line.inTurn(url, async () => {
    // Asked once it is this one's turn: it is the base as the last merge left it that counts.
    const blocker = runner.rebase ? await mergeBlocker(github, url) : ""
    if (blocker) {
      desk.say(`  · ${ticket.title} — GitHub says ${url} is ${blocker.toLowerCase()}`)
      return catchUp(desk, ticket, url, { refusal: REFUSALS[blocker], errands })
    }
    const refusal = await refusalOf(desk, url)
    if (!refusal) return merged(desk, ticket, url, { facts: [voice.say("merged-with", { method: runner.merge_method })] })
    if (runner.rebase && isBehind(refusal)) return catchUp(desk, ticket, url, { refusal, errands })
    if (await handedOver(desk, ticket, url, { refusal, errands })) return null
    return refused(desk, ticket, url, { refusal })
  })
}

/**
 * Pushed to after its review: back to review, not merged. Validating answers about the commit
 * that was read. The new head becomes the one to read; a head nobody recorded, or GitHub did
 * not give, is no reason to refuse.
 */
async function movedSinceReview(desk: DeliveryDesk, ticket: TicketRecord, url: string): Promise<HistoryEntry | null> {
  const { board, voice } = desk
  const reviewed = reviewedHead(board, ticket.id)
  const head = reviewed ? await pullRequestHead(desk.github, url) : ""
  if (!head || head === reviewed) return null
  forgetRebases(board, ticket.id)
  reviewing(board, ticket.id, head)
  desk.say(`  · ${ticket.title} — ${url} moved since its review, back in review`)
  desk.set(ticket, { status: "review", ...cleared(ticket) })
  const detail = { url, reviewed: reviewed.slice(0, 7), head: head.slice(0, 7) }
  desk.comment(
    ticket,
    voice.paragraphs(voice.say("pushed-after-review"), voice.say("pushed-after-review-detail", detail)),
  )
  return { ticket: ticket.title, id: ticket.id, status: "review", moved: url }
}

interface Refusal<Said = GitError | string> {
  refusal: Said
  errands: Errands[]
}

/**
 * Refused for a red check: handed to a session, unless its commit was already mended. Whether
 * the ticket stays validated for one. Not without `rebase`, since resolving replays the branch,
 * nor for a job still running, which is no verdict.
 */
async function handedOver(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  url: string,
  { refusal, errands }: Refusal,
): Promise<boolean> {
  if (!(refusal instanceof ChecksNotGreen) || refusal.state !== "failed" || !desk.config.runner.rebase) return false
  const project = await desk.projectOf(ticket)
  if (project.path === null) return false
  const head = await pullRequestHead(desk.github, url)
  if (head && mended(desk.board, ticket.id, head)) return false
  if (await desk.underReserve()) {
    desk.claimed.add(ticket.id)
    return true
  }
  desk.say(`  · ${ticket.title} — checks red, a session is sent after them`)
  desk.line.red.add(ticket.id)
  errands.push({ ticket, project })
  return true
}

/**
 * Put the branch back on top of its base, and ask again: at once only on a repository without
 * CI, since elsewhere the commit just pushed has no check yet, and no check reads as none red.
 */
async function catchUp(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  url: string,
  { refusal, errands }: Refusal,
): Promise<HistoryEntry | null> {
  const branches = await pullRequestBranches(desk.github, url)
  const project = await desk.projectOf(ticket)
  if (!branches || project.path === null) return refused(desk, ticket, url, { refusal })
  const { branch, base } = branches
  forgiveReplays(desk, ticket, url)
  if (rebaseCount(desk.board, ticket.id) >= MOST_REBASES) return movingBase(desk, ticket, url, base)
  const workdir = join(stateDir(), "scratch", `rebase-${shortId(ticket.id)}`)
  desk.say(`  · ${ticket.title} — merge refused, replaying ${branch} onto ${base}`)
  const failure = await replayPushed(desk.github, project.path, { branch, onto: base, workdir, settle })
  if (isConflict(failure) && resolvesConflicts(desk.config.runner, project.name)) {
    if (await desk.underReserve()) {
      desk.claimed.add(ticket.id)
      return null
    }
    desk.say(`    ! ${failure} — resolving it at the next free place`)
    errands.push({ ticket, project })
    return null
  }
  if (failure) {
    desk.say(`    ! ${branch} not replayed: ${failure}`)
    return refused(desk, ticket, url, { refusal, notes: [failure] })
  }
  await reviewedAgain(desk, ticket, url)
  const count = countReplay(desk, ticket, url)
  if (existsSync(join(project.path, ".github", "workflows"))) {
    desk.say(`    · ${branch} replayed — left validated for its checks`)
    return null
  }
  return mergeReplayed(desk, ticket, url, { branch, base, count })
}

/** The merge asked again at once, on a replay no CI will test. */
async function mergeReplayed(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  url: string,
  { branch, base, count }: { branch: string; base: string; count: number },
): Promise<HistoryEntry | null> {
  const { voice } = desk
  const replayed = voice.say("merge-rebased", { branch, base })
  const refusal = await refusalOf(desk, url)
  if (!refusal) {
    const facts = [voice.say("merged-with", { method: desk.config.runner.merge_method })]
    return merged(desk, ticket, url, { facts, notes: [replayed] })
  }
  if (!isBehind(refusal)) return refused(desk, ticket, url, { refusal, notes: [replayed] })
  if (count >= MOST_REBASES) return movingBase(desk, ticket, url, base)
  desk.say(`    · ${base} moved again — left validated for the next pass`)
  return null
}
