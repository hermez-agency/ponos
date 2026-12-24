/**
 * A job written beside its session, and read back by the runner that takes the session up —
 * `adoption.py`.
 *
 * The values of its secrets are left out: the vault is asked again. So is the step it was
 * branched from, which its session already holds. The names are the Python's, so that either
 * side takes back what the other started.
 */

import { Agent, Goal, kindOf, knownEffort, Project, subtypeOf } from "@ponos/core"
import { type Database, getTicket } from "@ponos/db"

import { isTable } from "../guards/decision.ts"
import { type RunningJob, runningJob } from "./desk.ts"

/** What a word of the file says: "" for the null Python writes where a path is none. */
const text = (value: unknown): string => (typeof value === "string" ? value : "")
const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : []

/** Its state as JSON, for `trackSession`. */
export function jobRecord(job: RunningJob): string {
  const { branch, base, workdir, body, log, model, effort, chosen, escalated, comments, notes } = job
  const { agent, backup, delivers, goal, kind, planning, plan, answer, prepared, project, resume } = job
  const { addresses, reference, review, reused, run, subtype, ticket, workers } = job
  return JSON.stringify({
    ticket: ticket.id,
    project,
    agent,
    goal,
    session_id: job.session,
    session_home: job.sessionHome || null,
    resumed: reused,
    ...{ branch, base, workdir, body, log, model, effort, chosen, escalated, comments, notes, backup, delivers },
    ...{ kind, subtype, reference, planning, plan, answer, prepared, resume, addresses, review, reused, run, workers },
  })
}

/** The job as it was; null when it cannot be read, or its ticket is gone. */
export function jobFrom(board: Database, written: string): RunningJob | null {
  let said: unknown
  try {
    said = JSON.parse(written)
  } catch {
    return null
  }
  if (!isTable(said)) return null
  const ticket = getTicket(board, text(said["ticket"]))
  const project = Project.safeParse(said["project"])
  const workdir = text(said["workdir"])
  if (!ticket || !project.success || !workdir) return null
  const planning = text(said["planning"])
  return runningJob({
    ticket,
    project: project.data,
    workdir,
    branch: text(said["branch"]),
    base: text(said["base"]),
    body: text(said["body"]),
    session: text(said["session_id"]),
    log: text(said["log"]),
    sessionHome: text(said["session_home"]),
    model: text(said["model"]),
    effort: knownEffort(said["effort"]),
    agent: Agent.catch({ name: "", brief: "", model: "" }).parse(said["agent"]),
    comments: texts(said["comments"]),
    notes: texts(said["notes"]),
    delivers: said["delivers"] !== false,
    secrets: {},
    workers: Number(said["workers"]) || 0,
    review: text(said["review"]),
    ...{
      goal: Goal.catch({ name: "", brief: "", criterion: "", due: "" }).parse(said["goal"]),
      kind: kindOf(text(said["kind"])),
      subtype: subtypeOf(said["subtype"]),
      reference: text(said["reference"]) || null,
      planning: planning === "propose" || planning === "carry" ? planning : "",
      plan: text(said["plan"]),
      answer: text(said["answer"]),
      chosen: said["chosen"] === true,
      escalated: said["escalated"] === true,
      resume: said["resume"] === true,
      run: typeof said["run"] === "number" ? said["run"] : null,
      reused: said["reused"] === true,
      backup: text(said["backup"]),
      prepared: text(said["prepared"]),
      addresses: texts(said["addresses"]),
    },
  })
}
