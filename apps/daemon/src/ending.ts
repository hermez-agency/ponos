/**
 * A session ended on somebody's word, and what becomes of its worktree — `web/tickets.py`.
 *
 * The Python does this in the console, which reads the same disk. Here the daemon does: it is
 * the one that holds the session, and the one that knows git. Whoever asked is answered once the
 * session and what it started are gone, and the worktree saved or removed; only then does the
 * ticket move.
 *
 * A session that was dead already answers nothing: nobody is waited for, and the worktree is
 * dealt with all the same.
 */

import { existsSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

import { shortId } from "@ponos/core"
import { stateDir } from "@ponos/db"

import { removeFolder } from "./folders.ts"
import { discard, isOrphan, isResidue } from "./git/leavings.ts"
import { GitError } from "./git/repository.ts"
import { removeWorktree, repositoryOf, save } from "./git/worktrees.ts"
import { clearStop, isHeld, requestStop, stopAcknowledged } from "./stopping.ts"

/** How long a session is given to go, in seconds. */
const PATIENCE = 60

export type StopAction = "pause" | "abandon"

export const isStopAction = (value: string): value is StopAction => value === "pause" || value === "abandon"

/** End the session of a ticket, its worktree committed on its branch (`pause`) or removed (`abandon`). */
export async function endSession(ticket: string, action: StopAction): Promise<void> {
  requestStop(ticket, action)
  try {
    if (isHeld(ticket)) await stopAcknowledged(ticket, PATIENCE)
  } finally {
    clearStop(ticket)
  }
  for (const path of foldersOf(ticket)) {
    if (action === "pause") await save(path, "ponos: sauvegarde avant la mise en pause")
    else await remove(path)
  }
}

/**
 * What the runner made for a ticket: found by the short identifier that ends their names, a
 * ticket worked in another project than its own being named after that one.
 */
export function foldersOf(ticket: string): string[] {
  return ["worktrees", "scratch"].flatMap((folder) => {
    const root = join(stateDir(), folder)
    if (!existsSync(root)) return []
    const names = readdirSync(root).filter((name) => name.endsWith(`-${shortId(ticket)}`))
    return names
      .toSorted()
      .map((name) => join(root, name))
      .filter((path) => statSync(path, { throwIfNoEntry: false })?.isDirectory())
  })
}

/** Still there afterwards, it is said, by name: the ticket is not abandoned as if it were gone. */
async function remove(path: string): Promise<void> {
  const repository = await repositoryOf(path)
  if (repository) await removeWorktree(repository, path)
  else if (isResidue(path) || isOrphan(path)) await discard(path)
  // A clone a session made in its scratch folder.
  else await removeFolder(path)
  if (existsSync(path)) throw new GitError(`${path} could not be removed — remove it by hand`)
}
