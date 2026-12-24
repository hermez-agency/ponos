/**
 * Running the session, and the two ways a ticket comes back from one — `execution.py`.
 *
 * With a repository, a branch and a pull request; without, a text on its page. What a run
 * learns on the way is kept on its job (`RunningJob`), which is also what is written down for
 * a runner started meanwhile to carry on.
 */

import { isCode, titleOf } from "@ponos/core"
import type { HistoryEntry } from "@ponos/db"

import { executeCode } from "./execution/code.ts"
import { type ExecutionDesk, type RunningJob, runningJob } from "./execution/desk.ts"
import { executeText } from "./execution/text.ts"
import type { PreparedJob } from "./preparation/desk.ts"

export async function execute(desk: ExecutionDesk, prepared: PreparedJob): Promise<HistoryEntry | null> {
  const { base, branch, project, ticket } = prepared
  if (desk.dryRun) {
    desk.say(`    (dry run) ${isCode(project) ? `${branch} from ${base}` : "document"}`)
    return { ticket: titleOf(ticket), id: ticket.id, status: "dry-run" }
  }
  return carryJob(desk, runningJob(prepared))
}

/** A job on its road: one just prepared, or one taken back with its session. */
export function carryJob(desk: ExecutionDesk, job: RunningJob): Promise<HistoryEntry | null> {
  return isCode(job.project) ? executeCode(desk, job) : executeText(desk, job)
}
