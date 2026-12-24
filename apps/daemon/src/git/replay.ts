/**
 * A branch replayed on a newer base, and where that stops — `git.py`.
 *
 * What GitHub refuses for being behind is replayed from the branch *as origin holds it*, in
 * a detached worktree of its own: the ticket's is usually long gone by the time somebody
 * validates, and another attempt may have the local branch checked out. The push is a lease
 * on the very commit that was replayed.
 */

import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { privateDir } from "@ponos/db"

import type { GitHub } from "../github/github.ts"
import { spoken } from "../shell.ts"
import { pushLeased } from "./push.ts"
import { conflicted, rebase, rebasing, type Settle } from "./rebase.ts"
import { complaint, git, hasRef, identity, writing } from "./repository.ts"
import { fetch, removeWorktree } from "./worktrees.ts"

/**
 * Replay a branch that is on GitHub onto its base, and push it again; why it could not, or
 * "". The rebase runs outside the repository's line — `settle` may build — and the push,
 * which moves `origin/<branch>` here, back in it.
 */
export async function replayPushed(
  github: GitHub,
  repository: string,
  { branch, onto, workdir, settle }: { branch: string; onto: string; workdir: string; settle?: Settle },
): Promise<string> {
  let was = ""
  const refused = await writing(repository, async () => {
    await fetch(repository)
    was = await commitOf(repository, `origin/${branch}`)
    if (!was) return `origin/${branch} is not here to replay`
    if (!(await hasRef(repository, `origin/${onto}`))) return `origin/${onto} is not here to replay onto`
    return detach(repository, workdir, was)
  })
  if (refused) return refused
  try {
    const failure = await rebase(workdir, `origin/${onto}`, settle)
    return failure || (await writing(repository, () => pushLeased(github, workdir, branch, was)))
  } finally {
    await removeWorktree(repository, workdir)
  }
}

async function commitOf(repository: string, reference: string): Promise<string> {
  const asked = await git(["rev-parse", "--verify", "--quiet", reference], repository)
  return asked.ok ? asked.out : ""
}

async function detach(repository: string, workdir: string, commit: string): Promise<string> {
  await git(["worktree", "prune"], repository)
  privateDir(dirname(workdir))
  if (existsSync(workdir)) await removeWorktree(repository, workdir)
  const added = await git(["worktree", "add", "--detach", workdir, commit], repository)
  return added.ok ? "" : `git worktree add: ${complaint(added)}`
}

/** How much of a diff goes into the prompt of the session that resolves it. */
const DIFF_LIMIT = 40_000

/** A pull request's branch being replayed in a worktree of its own, left where git stopped. */
export interface Replay {
  /** The commit it was replayed from, and the one it goes onto. */
  was: string
  onto: string
  /** The files it could not merge: the rebase is still in progress on them. */
  conflicts: string[]
  /** What landed on the base since the branch left it. */
  arrived: string
  diff: string
  /** Why it could not even get that far: nothing else is then worth reading. */
  error: string
}

/**
 * `replayPushed` without the abort: a rebase that hits a conflict is left in progress,
 * because resolving it is the whole point. What `settle` can settle is settled first, and a
 * replay it carries to its end has no conflict left.
 */
export async function beginReplay(
  repository: string,
  { branch, onto, workdir, settle }: { branch: string; onto: string; workdir: string; settle?: Settle },
): Promise<Replay> {
  const replay: Replay = { was: "", onto: "", conflicts: [], arrived: "", diff: "", error: "" }
  await writing(repository, async () => {
    await fetch(repository)
    replay.was = await commitOf(repository, `origin/${branch}`)
    replay.onto = await commitOf(repository, `origin/${onto}`)
    if (!replay.was || !replay.onto) {
      replay.error = `origin/${replay.was ? onto : branch} is not here to replay`
      return
    }
    const fork = (await git(["merge-base", replay.was, replay.onto], repository)).out
    const log = await git(["log", "--oneline", "--no-decorate", `${fork}..${replay.onto}`], repository)
    const { out: diff } = await git(["diff", `${fork}..${replay.was}`], repository)
    replay.arrived = log.out
    replay.diff = diff.length <= DIFF_LIMIT ? diff : `${diff.slice(0, DIFF_LIMIT)}\n[… cut]`
    replay.error = await detach(repository, workdir, replay.was)
  })
  if (replay.error) return replay
  const done = await git(["rebase", `origin/${onto}`], workdir, { environment: await identity(workdir) })
  if (!done.ok && settle && (await conflicted(workdir)).length > 0) {
    const failure = await settle(workdir, `origin/${onto}`)
    if (!(await rebasing(workdir))) return { ...replay, error: failure }
  }
  replay.conflicts = await conflicted(workdir)
  if (!done.ok && replay.conflicts.length === 0) {
    await git(["rebase", "--abort"], workdir)
    replay.error = spoken(done.out, done.err)[0] ?? `git rebase origin/${onto} failed`
  }
  return replay
}

/**
 * Those of the files that still carry a conflict marker, read off the files: a marker
 * committed by a resolution that added a file without resolving it is what git no longer sees.
 */
export function withMarkers(worktree: string, files: readonly string[]): string[] {
  return files.filter((name) => {
    try {
      return /^(?:<<<<<<< |>>>>>>> |<<<<<<<$)/m.test(readFileSync(join(worktree, name), "utf8"))
    } catch {
      return false // deleted on purpose, a resolution like any other
    }
  })
}
