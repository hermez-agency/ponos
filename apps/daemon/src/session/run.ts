/**
 * Running a Claude Code session, and knowing what it did — `session.py`.
 *
 * It runs in `--print` mode with `stream-json` output, held by a process of its own
 * (`tether/main.ts`) and followed through its log.
 */

import { statSync } from "node:fs"

import { dropTmp, stopProcesses, sweep } from "../leftovers.ts"
import { log } from "../log.ts"
import { outcomeOf } from "./ending.ts"
import { follow, type Following } from "./follow.ts"
import { endGroup } from "./group.ts"
import type { Handle } from "./handle.ts"
import { type Launch, launch } from "./launch.ts"
import type { Outcome } from "./outcome.ts"

export interface Running extends Following {
  /** Told the session's handle the moment it exists, to write it down for whoever comes after. */
  track?: (handle: Handle) => void
}

/** One session, from its start to what it came to. */
export function runSession(asked: Launch, { track, ...following }: Running = {}): Promise<Outcome> {
  const handle = launch(asked)
  try {
    track?.(handle)
  } catch (error) {
    log.error(`the session was not written down for a restart: ${error instanceof Error ? error.message : String(error)}`)
  }
  return finish(handle, asked.masking, following)
}

/** A session a runner before this one started: followed from where it is, its steps not told again. */
export function adoptSession(handle: Handle, masking: Launch["masking"], following: Following = {}): Promise<Outcome> {
  const skip = statSync(handle.log, { throwIfNoEntry: false })?.size ?? 0
  return finish(handle, masking, { ...following, skip })
}

/** Follow a session to its end, then clean up after it and say what it came to. */
async function finish(handle: Handle, masking: Launch["masking"], following: Following): Promise<Outcome> {
  const followed = await follow(handle, following)
  // Whatever the way out, nothing the session started stays behind it.
  await endGroup(handle.pid)
  await stopProcesses(handle.cwd)
  await sweep(handle.cwd)
  await dropTmp(handle.tmp)
  // Written by the CLI itself, so masked once it has let go of it.
  masking.scrub(handle.stderr)
  return outcomeOf({
    ...followed,
    session: handle.session,
    log: handle.log,
    stderr: handle.stderr,
    seconds: Date.now() / 1000 - handle.started,
    timeoutMinutes: handle.timeoutMinutes,
  })
}
