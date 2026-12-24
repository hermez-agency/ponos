/** How a merge ends, whichever road led to it: done, refused, or a base nobody catches. */

import { firstLine } from "@ponos/core"
import {
  forgetBaseWait,
  forgetBillingWait,
  forgetRebases,
  type HistoryEntry,
  rebased,
  reviewing,
  type TicketRecord,
  type TicketValues,
} from "@ponos/db"

import { isBilling } from "../ci.ts"
import { GitError } from "../git/repository.ts"
import { ChecksNotGreen, mergePullRequest, unstartedChecks } from "../github/checks.ts"
import { pullRequestHead } from "../github/pull-requests.ts"
import { billingHeld } from "./billing.ts"
import type { DeliveryDesk } from "./desk.ts"

/**
 * How many times a validated branch is replayed before the runner stops chasing its base and
 * asks: twice is a base that moved once more during the first replay, three times a loop.
 */
export const MOST_REBASES = 2

/** The names of checks, the way a report quotes them. */
export function quoted(names: readonly string[]): string {
  return names.map((name) => `\`${name}\``).join(", ")
}

/** The card's line emptied, when a forced merge left its refusal there. */
export function cleared(ticket: TicketRecord): TicketValues {
  return ticket.progress ? { progress: "" } : {}
}

/** Merge it as the configuration says; why GitHub, or the runner itself, would not. */
export async function refusalOf(desk: DeliveryDesk, url: string): Promise<GitError | null> {
  const { runner, claude } = desk.config
  try {
    await mergePullRequest(desk.github, url, { method: runner.merge_method, signed: claude.attribution })
    return null
  } catch (error) {
    if (error instanceof GitError) return error
    throw error
  }
}

/** The runner pushed to the branch itself: that commit is the one reviewed now. */
export async function reviewedAgain(desk: DeliveryDesk, ticket: TicketRecord, url: string): Promise<void> {
  reviewing(desk.board, ticket.id, await pullRequestHead(desk.github, url))
}

/** One more replay of that ticket; how many that makes. */
export function countReplay(desk: DeliveryDesk, ticket: TicketRecord, url: string): number {
  desk.line.replayed(ticket, url)
  return rebased(desk.board, ticket.id)
}

/** Strike off the replays this runner's own merges made necessary. */
export function forgiveReplays(desk: DeliveryDesk, ticket: TicketRecord, url: string): void {
  if (desk.line.movedByUs(ticket, url)) forgetRebases(desk.board, ticket.id)
}

/** Done, and said so: the pull request is in. */
export function merged(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  url: string,
  { facts, notes = [] }: { facts: readonly string[]; notes?: readonly string[] },
): HistoryEntry {
  const { board, voice } = desk
  forgetRebases(board, ticket.id)
  forgetBaseWait(board, ticket.id)
  forgetBillingWait(board, ticket.id)
  desk.line.landed(url)
  desk.say(`  ✓ ${ticket.title} — pull request merged, moved to done`)
  desk.set(ticket, { status: "done", ...cleared(ticket) })
  desk.comment(ticket, voice.report(voice.verdict("merged", voice.pullRequest(url), ...facts), url, ...notes))
  return { ticket: ticket.title, id: ticket.id, status: "done", merged: url }
}

/**
 * A merge that was refused, and nothing more the runner can do about it. Null for the two
 * refusals that are no word on the work: a job still running, and the account's billing.
 */
export async function refused(
  desk: DeliveryDesk,
  ticket: TicketRecord,
  url: string,
  { refusal, notes = [] }: { refusal: GitError | string; notes?: readonly string[] },
): Promise<HistoryEntry | null> {
  const { voice } = desk
  forgetRebases(desk.board, ticket.id)
  const checks = refusal instanceof ChecksNotGreen ? refusal : null
  const names = quoted(checks?.names ?? [])
  if (checks?.state === "pending") {
    desk.say(`    · ${ticket.title} — ${voice.say("merge-checks-running", { names })}`)
    return null
  }
  // A line left from review would contradict the column it lands in.
  if (ticket.progress) desk.set(ticket, { progress: "" })
  if (checks) {
    const unstarted = await unstartedChecks(desk.github, url)
    if (isBilling(unstarted)) {
      desk.comment(ticket, billingHeld(desk, ticket, url, unstarted))
      return null
    }
    return desk.fail(ticket, {
      code: "merge.checks-failed",
      reason: voice.say("merge-checks-red"),
      detail: voice.paragraphs(url, ...notes, names),
      blocked: true,
      question: voice.say("merge-checks-red-question", { names, url }),
    })
  }
  return desk.fail(ticket, {
    code: "merge.refused",
    reason: voice.say("merge-refused"),
    detail: voice.paragraphs(url, ...notes, refusal instanceof Error ? refusal.message : refusal),
    blocked: true,
    question: voice.say("merge-refused-question", { error: firstLine(refusal) }),
  })
}

/** A base that moves faster than the replays: asked about, rather than chased. */
export function movingBase(desk: DeliveryDesk, ticket: TicketRecord, url: string, base: string): HistoryEntry {
  forgetRebases(desk.board, ticket.id)
  return desk.fail(ticket, {
    code: "merge.base-moving",
    reason: desk.voice.say("rebased-too-often", { base }),
    detail: url,
    blocked: true,
    question: desk.voice.say("rebased-too-often-question", { count: MOST_REBASES, base }),
  })
}
