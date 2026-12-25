/** The prompt a ticket's session opens on: its template, and all that is told beside it — `execution.py`. */

import { addressOf, approvedPlan, proposePlan, publicId, subtypeSection } from "@ponos/core"
import { ticketResultVersions } from "@ponos/db"

import { kindSection } from "../prompts/held.ts"
import { currentResult, ticketPrompt } from "../prompts/ticket.ts"
import { isReviewed, openCaptures } from "../review.ts"
import type { Browsing, ExecutionDesk, RunningJob } from "./desk.ts"
import { diagnosticTold } from "./diagnosis.ts"
import { spared } from "./given.ts"

/** The ticket's own work, or an errand around it, which is told neither its sub-type nor its plan. */
export function toldTo(
  desk: ExecutionDesk,
  job: RunningJob,
  template: string,
  { own, browsing }: { own: boolean; browsing: Browsing },
): string {
  const { config, ledger, library, memories, notes, voice } = desk
  const { addresses, agent, base, body, branch, comments, goal, project, secrets, ticket, workdir, workers } = job
  const page = project.page_id
  const parts = [
    ticketPrompt(template, {
      title: ticket.title,
      body,
      url: addressOf(ledger.page(ticket.id).url, publicId(ticket)),
      repo: project.path ?? workdir,
      branch,
      base,
      language: voice.instruction(),
      context: {
        project: project.name,
        standing: desk.standing(),
        brief: project.brief,
        notes: notes.read(page).kept,
        memories: memories.forPrompt(page),
        library: library.forPrompt(page),
        goal,
        agent,
        comments: [...comments],
      },
      rules: {
        allowed: config.permissions.allowed,
        ask: config.permissions.ask,
        owners: Object.entries(config.github).flat(),
      },
      signed: config.claude.attribution,
      kind: project.path ? (own ? subtypeSection(job.subtype) : "") : kindSection(job.kind, job.reference ?? ""),
      resumed: resumedFrom(desk, job, own),
      secrets: Object.keys(secrets).filter((name) => !addresses.includes(name)).toSorted(),
      addresses,
      workers,
    }),
    own ? planned(job) : "",
    browsing.told,
    diagnosticTold(desk, job),
  ]
  const versions = spared("the result of the ticket was not read", [], () => ticketResultVersions(desk.board, ticket.id))
  const [last] = versions
  return parts.filter(Boolean).join("\n\n") + (last ? currentResult(last.text, last.version) : "")
}

function planned({ answer, plan, planning }: RunningJob): string {
  if (planning === "propose") return proposePlan(plan)
  return planning === "carry" && plan ? approvedPlan({ plan, answer }) : ""
}

/** What its worktree already holds, and what was done to it before the session. */
function resumedFrom(desk: ExecutionDesk, job: RunningJob, own: boolean): string {
  const { backup, base, prepared, project, reused, workdir } = job
  const lines: string[] = []
  if (reused) {
    lines.push(
      "This ticket has run before, and its branch already carries what that session committed, replayed on top of " +
        `\`${base}\`. Read \`git log ${base}..HEAD\` and its diff first: you are continuing that work, not starting it again.`,
    )
  }
  if (backup) {
    lines.push(
      "A worktree of this ticket was left interrupted (a rebase, a merge or a detached HEAD with changes) by an " +
        "earlier session. Everything it held, conflict markers included, is saved on the local branch " +
        `\`${backup}\`: \`git log -p ${base}..${backup}\` shows it, and \`git diff HEAD ${backup}\` compares it with ` +
        "what you have. Take from it what is worth keeping.",
    )
  }
  if (prepared) lines.push(prepared)
  if (own && project.path && isReviewed(desk, project.page_id)) {
    lines.push(
      `If you take screenshots, save them in \`${openCaptures(workdir)}\` (outside the repository): the review of ` +
        "your branch is given their list.",
    )
  }
  return lines.map((line) => `- ${line}\n`).join("")
}
