/** « Plan d'abord »: whether a ticket's session plans, carries out a plan, or neither — `preparation.py`. */

import { hasReported, isApproved, isCode, pendingPlan, plansFirst, priorityScore, subtypeOf } from "@ponos/core"
import { RUNNER_NAME, type TicketValues } from "@ponos/db"

import { commentsOf } from "../reports/comments.ts"
import type { PreparationDesk, PreparedJob } from "./desk.ts"

/**
 * A plan proposed on the ticket comes first: a yes carries it out, and so does a box unticked
 * by hand since; any other answer has the next session plan again, amended. Then the box.
 * Then the project's rule, on a ticket's first run only: a yes is not to be taken back by the
 * next claim. Only a code ticket plans: what is held back is code being written.
 */
export function settlePlan(desk: PreparationDesk, job: PreparedJob): void {
  if (!isCode(job.project)) return
  const { settings, voice } = desk
  const { plan_first: ticked, id, priority } = job.ticket
  const comments = commentsOf(desk, id)
  const pending = pendingPlan(comments, RUNNER_NAME)
  if (pending) {
    job.plan = pending.plan
    if (isApproved(pending) || !ticked) {
      job.planning = "carry"
      job.answer = pending.answer
      job.notes.push(voice.say("plan-approved"))
    } else job.planning = "propose"
    return
  }
  if (ticked) {
    job.planning = "propose"
    return
  }
  if (hasReported(comments)) return
  if (!plansFirst(settings.plan(job.project.page_id), priorityScore(priority), subtypeOf(job.subtype))) return
  job.planning = "propose"
  job.notes.push(voice.say("plan-ticked"))
}

/** The box as the claim leaves it: unticked once a plan is approved, ticked when the rule asked for one. */
export function planBox({ planning, ticket }: PreparedJob): TicketValues {
  if (planning === "carry") return { plan_first: false }
  return planning === "propose" && !ticket.plan_first ? { plan_first: true } : {}
}
