/**
 * The worktree every ticket gets, and how it is given back — `git.py`.
 *
 * One rule, and it is not negotiable: **a ticket is never worked on in the main
 * repository**. Its own worktree, on its own branch, leaves your working copy exactly as
 * you left it.
 *
 * A second follows: **a ticket that has run before is picked up, not refused**. Its branch
 * ends with its id, so the one a failed session left is the one the next attempt asks for:
 * it is checked out again and replayed on the newest base. Nothing is thrown away to make
 * room, and nothing another worktree is holding is touched.
 */

import { existsSync, lstatSync } from "node:fs"
import { dirname, join } from "node:path"

import { privateDir, stateDir } from "@ponos/db"

import { log } from "../log.ts"
import { changedInOrphan, discard, isOrphan, moment, shown } from "./leavings.ts"
import { rebase } from "./rebase.ts"
import {
  commitsAhead,
  complaint,
  git,
  GitError,
  hasRef,
  heldWork,
  identity,
  isDirty,
  samePath,
  writing,
} from "./repository.ts"

export function fetch(repository: string): Promise<void> {
  return writing(repository, async () => {
    await git(["fetch", "--quiet", "origin"], repository, { timeout: 180 })
  })
}

/** What making the ticket's worktree took, as facts: `Voice.branchNote` writes the sentence. */
export interface Worktree {
  /** The branch was already there, replayed: the push that follows is no fast-forward. */
  reused: boolean
  branch: string
  /** Its worktree was still there, an earlier attempt left it, or it was on origin only. */
  why: "" | "held" | "left" | "pushed"
  carried: number
  start: string
  /** Why it could not be replayed onto `start`. */
  failure: string
  /** The branch an interrupted worktree was saved to before it was given up. */
  backup: string
  /** What was done with what an earlier attempt left in the ticket's directory. */
  cleared: string
}

/** The worktrees git knows of that repository: their path, and the branch each holds. */
async function listed(repository: string): Promise<{ path: string; branch: string }[] | null> {
  const asked = await git(["worktree", "list", "--porcelain"], repository)
  if (!asked.ok) return null
  return asked.out.split("\n\n").map((block) => {
    const said = (key: string) => {
      const line = block.split("\n").find((one) => one.startsWith(`${key} `))
      return line ? line.slice(key.length + 1) : ""
    }
    return { path: said("worktree"), branch: said("branch").replace(/^refs\/heads\//, "") }
  })
}

/** `runner.worktree_exclude`, as the directories it names. */
export function exclusions(setting: string): string[] {
  return setting
    .split(",")
    .map((name) => name.trim().replace(/^\/+|\/+$/g, ""))
    .filter(Boolean)
}

/**
 * Fill a worktree made with `--no-checkout`, minus some directories. Before the first file
 * is written rather than after: the disk filled on a video being checked out.
 */
async function leaveOut(path: string, exclude: readonly string[]): Promise<void> {
  for (const step of [
    ["sparse-checkout", "set", "--no-cone", "/*", ...exclude.map((name) => `!/${name}`)],
    ["reset", "--hard", "-q", "HEAD"],
  ]) {
    const done = await git(step, path)
    if (!done.ok) throw new GitError(`git ${step[0]}: ${complaint(done)}`)
  }
}

/** The ticket's worktree, on its own branch, off the latest state of `base`. */
export function addWorktree(
  repository: string,
  path: string,
  { branch, base, exclude = [] }: { branch: string; base: string; exclude?: readonly string[] },
): Promise<Worktree> {
  const make = async (...args: string[]) => {
    const deferred = exclude.length > 0 ? ["--no-checkout"] : []
    const made = await git(["worktree", "add", ...deferred, ...args], repository)
    if (!made.ok) throw new GitError(`git worktree add: ${complaint(made)}`)
    if (exclude.length > 0) await leaveOut(path, exclude)
  }
  return writing(repository, async () => {
    const start = (await hasRef(repository, `origin/${base}`)) ? `origin/${base}` : base
    // Directories somebody deleted by hand still count as holding their branch.
    await git(["worktree", "prune"], repository)
    const backup = await rescue(repository, path, branch)
    const local = await hasRef(repository, `refs/heads/${branch}`)
    const remote = await hasRef(repository, `refs/remotes/origin/${branch}`)
    privateDir(dirname(path))

    if (!local && !remote) {
      const cleared = await makeRoom(repository, path, base, branch)
      await make("-b", branch, path, start)
      return { reused: false, branch: "", why: "", carried: 0, start: "", failure: "", backup, cleared }
    }

    const holder = (await listed(repository))?.find((one) => one.branch === branch)?.path ?? ""
    if (holder && !samePath(holder, path)) {
      throw new GitError(
        `branch ${branch} is checked out in ${holder} — another attempt at this ticket is either running or ` +
          `was kept for a post-mortem.\n  git -C ${repository} worktree remove ${holder}   once you are done with it`,
      )
    }
    let cleared = ""
    if (!holder) {
      cleared = await makeRoom(repository, path, base, branch)
      if (local) await make(path, branch)
      else await make("--track", "-b", branch, path, `origin/${branch}`)
    }
    const why = holder ? "held" : local ? "left" : "pushed"
    const carried = await commitsAhead(path, base)
    const failure = await rebase(path, start)
    return { reused: true, branch, why, carried, start, failure, backup, cleared }
  })
}

// -- a session killed mid-way ------------------------------------------------

/** What a worktree can be in the middle of, by the file git leaves while it is. */
const OPERATIONS = [
  ["rebase", "rebase-merge"],
  ["rebase", "rebase-apply"],
  ["merge", "MERGE_HEAD"],
  ["cherry-pick", "CHERRY_PICK_HEAD"],
  ["revert", "REVERT_HEAD"],
] as const

/**
 * What a worktree was left in the middle of, "" for nothing: an operation still under way,
 * or a HEAD on no branch while files have changed. Any of those would refuse the ticket for
 * good.
 */
export async function interrupted(worktree: string): Promise<string> {
  const folder = await git(["rev-parse", "--absolute-git-dir"], worktree)
  if (folder.ok && folder.out) {
    const found = OPERATIONS.find(([, marker]) => existsSync(join(folder.out, marker)))
    if (found) return found[0]
  }
  const onBranch = await git(["symbolic-ref", "--quiet", "HEAD"], worktree)
  return !onBranch.ok && (await isDirty(worktree)) ? "detached" : ""
}

/** Everything a worktree holds, committed with no hook: one that fails on half-done work is why. */
async function commitAll(worktree: string, message: string, ...options: string[]): Promise<boolean> {
  await git(["add", "-A"], worktree)
  const quiet = ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false"]
  const made = await git([...quiet, "commit", "--no-verify", ...options, "-m", message], worktree, {
    environment: await identity(worktree),
  })
  return made.ok
}

/**
 * Save an interrupted worktree to `ponos/backup/<id>-<date>`, give it up, and say where it
 * went. The ticket's own branch, which git leaves untouched until a rebase ends, is then
 * checked out again as it was. Nothing is given up before the backup exists: a commit that
 * cannot be made stops the ticket rather than lose the work.
 */
export async function rescue(repository: string, path: string, branch: string): Promise<string> {
  if (!existsSync(join(path, ".git")) || isOrphan(path)) return ""
  const operation = await interrupted(path)
  if (!operation) return ""
  const name = `ponos/backup/${branch.slice(branch.lastIndexOf("-") + 1)}-${moment()}`
  const committed = await commitAll(path, `ponos: sauvegarde d'un worktree interrompu (${operation})`, "--allow-empty")
  const saved = await git(["branch", name, "HEAD"], path)
  if (!committed || !saved.ok) {
    const why = saved.err || "its changes could not be committed"
    throw new GitError(`${path} was interrupted in a ${operation} and could not be saved: ${why}`)
  }
  if (operation !== "detached") await git([operation, "--abort"], path)
  await removeWorktree(repository, path)
  return name
}

/**
 * Commit whatever a worktree holds on the ticket's own branch, which the next session picks
 * up. Not in the middle of a rebase: a commit there would be taken for its resolution, and
 * `rescue` saves that one.
 */
export async function save(worktree: string, message: string): Promise<boolean> {
  if (!existsSync(join(worktree, ".git")) || (await interrupted(worktree)) || !(await isDirty(worktree))) return false
  return commitAll(worktree, message)
}

// -- making room, and giving back --------------------------------------------

/**
 * Clear the ticket's directory, unless what is in it is somebody's work: commits of its own,
 * changes never committed, or a git that cannot say. What was done, as a sentence.
 */
async function makeRoom(repository: string, path: string, base: string, branch: string): Promise<string> {
  if (!existsSync(path)) return ""
  let aside: string
  if (isOrphan(path)) {
    const changed = await changedInOrphan(repository, path, base, branch)
    if (changed.length > 0) {
      const orphans = join(stateDir(), "orphans")
      throw new GitError(
        `${path} is what is left of a worktree git no longer knows, and it holds changes that were never ` +
          `committed: ${shown(changed)}.\n` +
          `  mkdir -p ${orphans} && mv ${path} ${orphans}/   puts it aside, and the ticket can run again`,
      )
    }
    log.warning(`${path}: orphaned worktree, with nothing uncommitted — cleared`)
    aside = await discard(path)
  } else {
    if (existsSync(join(path, ".git"))) {
      const { ahead, dirty } = await heldWork(path, base)
      if (ahead > 0 || dirty) {
        throw new GitError(
          `${path} still holds work from an earlier attempt.\n` +
            "  ponos clean --force   removes it, and says so when it would not",
        )
      }
    }
    aside = await removeWorktree(repository, path)
  }
  if (aside) return `leftovers of an earlier attempt moved aside to ${aside}`
  return existsSync(path) ? "" : "leftovers of an earlier attempt removed"
}

/**
 * The repository `worktree` is a linked worktree of, or "". The answer decides which
 * repository has a worktree removed and a branch deleted, so three things have to hold: the
 * directory has a `.git` *file*; git may not climb past its parent, to a home under
 * dotfiles; and that repository lists this very directory among its worktrees.
 */
export async function repositoryOf(worktree: string): Promise<string> {
  try {
    if (!lstatSync(join(worktree, ".git")).isFile()) return ""
  } catch {
    return ""
  }
  const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"], worktree, {
    environment: { GIT_CEILING_DIRECTORIES: dirname(worktree) },
  })
  if (!common.ok || !common.out) return ""
  const repository = dirname(common.out)
  const known = await listed(repository)
  return known?.some((one) => one.path && samePath(one.path, worktree)) ? repository : ""
}

/**
 * Remove a worktree and its registration, and never leave an orphan behind: git drops the
 * registration even when it stops at a file it cannot delete. "" when the directory is gone,
 * else where it was put aside.
 */
export function removeWorktree(repository: string, path: string): Promise<string> {
  return writing(repository, async () => {
    const removed = await git(["worktree", "remove", "--force", path], repository)
    try {
      if (!existsSync(path)) return ""
      if (!removed.ok) log.warning(`git worktree remove ${path}: ${complaint(removed)}`)
      const aside = await discard(path)
      if (!aside && existsSync(path)) log.warning(`${path} is still there after git worktree remove`)
      return aside
    } finally {
      await git(["worktree", "prune"], repository)
    }
  })
}

/** A detached checkout of the latest `base`, to look at the project as it was. The error, or "". */
export function addBaseWorktree(repository: string, path: string, base: string): Promise<string> {
  return writing(repository, async () => {
    const start = (await hasRef(repository, `origin/${base}`)) ? `origin/${base}` : base
    await git(["worktree", "prune"], repository)
    privateDir(dirname(path))
    const made = await git(["worktree", "add", "--detach", path, start], repository)
    return made.ok ? "" : complaint(made, "git worktree add failed")
  })
}

/**
 * Drop a branch whose worktree has just been removed. Forced: the caller has established
 * that it carries nothing of its own, and `--delete` alone would compare it with whatever
 * the main checkout happens to be sitting on. Why git refused, or "".
 */
export async function deleteBranch(repository: string, branch: string): Promise<string> {
  const dropped = await writing(repository, () => git(["branch", "--delete", "--force", branch], repository))
  return dropped.ok ? "" : complaint(dropped, "git branch failed")
}
