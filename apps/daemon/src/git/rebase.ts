/** A rebase, and what it says when it stops — `git.py`. */

import { existsSync } from "node:fs"

import { absolute, spoken } from "../shell.ts"
import { git, identity } from "./repository.ts"

/**
 * What carries a stopped rebase as far as it can: given the worktree and what it is replayed
 * onto, why it failed, or "" — see `generated.ts`.
 */
export type Settle = (worktree: string, onto: string) => Promise<string>

/** The files git stopped on, unmerged in the index. */
export async function conflicted(worktree: string): Promise<string[]> {
  const asked = await git(["diff", "--name-only", "--diff-filter=U"], worktree)
  return asked.ok ? spoken(asked.out) : []
}

/** Is a rebase still in progress there — stopped, and never carried to its end? */
export async function rebasing(worktree: string): Promise<boolean> {
  for (const name of ["rebase-merge", "rebase-apply"]) {
    const found = await git(["rev-parse", "--git-path", name], worktree)
    if (found.ok && found.out && existsSync(absolute(found.out, worktree))) return true
  }
  return false
}

/**
 * Replay the branch on top of `onto`; why it could not, or "".
 *
 * `--autostash`: a worktree kept from a failed session usually holds changes never committed,
 * and those are what the next one carries on from. A rebase that stops is aborted: an agent
 * that opens on a conflicted index starts resolving somebody else's merge. `settle` is
 * offered it first.
 */
export async function rebase(worktree: string, onto: string, settle?: Settle): Promise<string> {
  const done = await git(["rebase", "--autostash", onto], worktree, { environment: await identity(worktree) })
  if (done.ok) return ""
  if (settle && (await conflicted(worktree)).length > 0) {
    const failure = await settle(worktree, onto)
    if (!(await rebasing(worktree))) return failure
  }
  // Read off the index, not off what git printed: git speaks the machine's language.
  const unmerged = await conflicted(worktree)
  await git(["rebase", "--abort"], worktree)
  if (unmerged.length > 0) return `CONFLICT in ${unmerged.join(", ")}`
  const said = spoken(done.out, done.err)
  return said.find((line) => line.startsWith("CONFLICT")) ?? said[0] ?? `git rebase ${onto} failed`
}

/** Did that replay stop on a conflict, rather than on anything else? */
export function isConflict(failure: string): boolean {
  return failure.startsWith("CONFLICT")
}
