/**
 * “Start again from here”: a ticket's next session, cut from one step of an earlier one —
 * `forks.py`.
 *
 * **Claude Code does the cutting.** `--resume --fork-session --resume-session-at <message>`
 * writes a new conversation and leaves the old file as it was; a transcript truncated by us
 * would break on the first change to a format that is not ours.
 *
 * **The worktree is not put back.** The conversation is rewound, the code is not: the new
 * session meets the branch as it is now, and is told so.
 */

import { createReadStream } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline"

import { head, trim } from "@ponos/core"
import { claudeDir, installation } from "@ponos/core/agent"
import { type Database, type Fork, getRun, keepFork, stepAnchor } from "@ponos/db"

import { namesIn } from "./files.ts"

/** What the message is cut to: a few lines of direction, not a second ticket. */
const MESSAGE = 4000

/** A step no new session can start from, said in words the console shows. */
export class ForkRefused extends Error {}

export class NoSuchRun extends Error {}

/**
 * Does Claude Code still have this session, with this message in it? Read, not trusted: the
 * CLI prunes its sessions, and a run started over changed session on the way.
 */
export async function holds(session: string, anchor: string): Promise<boolean> {
  const projects = join(claudeDir(installation()), "projects")
  const needle = `"uuid":"${anchor}"`
  for (const project of namesIn(projects)) {
    try {
      const transcript = createReadStream(join(projects, project, `${session}.jsonl`))
      for await (const line of createInterface({ input: transcript, crlfDelay: Infinity })) {
        if (line.includes(needle)) return true
      }
    } catch {
      // Not filed under that project, or not ours to read.
    }
  }
  return false
}

/** Write down that the ticket of this run starts again from this step of it, or throw first. */
export async function askFork(
  board: Database,
  { run, position, message = "" }: { run: number; position: number; message?: string },
): Promise<Fork> {
  const found = getRun(board, run)
  if (!found) throw new NoSuchRun(`no such run: ${run}`)
  if (!found.ended_at) {
    throw new ForkRefused("this session is still going: stop it before starting again from one of its steps")
  }
  const anchor = stepAnchor(board, run, position)
  if (!anchor) throw new ForkRefused("a new session cannot start from this step")
  const session = found.session
  if (!session || !(await holds(session, anchor))) {
    throw new ForkRefused(
      "this session is no longer on this machine: it cannot be started again from one of its steps",
    )
  }
  const said = head(trim(message), MESSAGE)
  return keepFork(board, { ticket: found.ticket, run, position, session, anchor, message: said })
}
