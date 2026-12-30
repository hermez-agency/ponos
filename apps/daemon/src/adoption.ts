/**
 * Taking back the sessions a runner before this one started — `adoption.py`.
 *
 * A session outlives the process that started it: it is held by a tether of its own, and what
 * it says goes to a file. Its handle and its ticket's job are in `ponos.db` from the moment it
 * starts, so a daemon that restarts follows it to its end and delivers its work, instead of
 * running the ticket a second time.
 */

import { isCode, titleOf } from "@ponos/core"
import { followedSessions, type HistoryEntry, untrackSession } from "@ponos/db"

import { carryJob } from "./execution.ts"
import { maskKey, takeBackKey } from "./execution/console-key.ts"
import type { ExecutionDesk } from "./execution/desk.ts"
import { jobFrom } from "./execution/record.ts"
import { log } from "./log.ts"
import { type Handle, handleOf, hasEnded } from "./session/handle.ts"
import { adoptSession } from "./session/run.ts"

export interface Orphan {
  ticket: string
  /** "" for one that works in no repository, or is only followed to its end. */
  project: string
  title: string
  work: () => Promise<HistoryEntry | null>
}

/** Every session still written down: its ticket is carried on, or it is seen out when nobody knows its job. */
export function orphans(desk: ExecutionDesk): Orphan[] {
  const { board, say } = desk
  return followedSessions(board).flatMap(({ handle: written, job: record, session, ticket }) => {
    const handle = handleOf(written)
    if (!handle) {
      untrackSession(board, session)
      return []
    }
    maskKey(desk, handle)
    const job = record ? jobFrom(board, record) : null
    if (!job) {
      say(`  ⇠ session ${session} followed to its end, not carried on`)
      return [{ ticket, project: "", title: "", work: () => seenOut(desk, handle) }]
    }
    Object.assign(job, { adopted: handle, adoptable: true })
    say(`  ⇠ ${titleOf(job.ticket)} — session ${session} taken back${hasEnded(handle) ? ", already ended" : ""}`)
    return [
      {
        ticket,
        project: isCode(job.project) ? job.project.name : "",
        title: titleOf(job.ticket),
        work: () => desk.guarded(job.ticket, () => carryJob(desk, job)),
      },
    ]
  })
}

/** An errand's session: what it was for is the next look's to find again, once it is no longer running. */
async function seenOut(desk: ExecutionDesk, handle: Handle): Promise<null> {
  const { board, masking } = desk
  try {
    await adoptSession(handle, masking)
  } catch (error) {
    log.error(`the session ${handle.session} was not seen to its end: ${String(error)}`)
  }
  untrackSession(board, handle.session)
  takeBackKey(desk, handle)
  return null
}
