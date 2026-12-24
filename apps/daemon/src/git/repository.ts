/**
 * What is asked of a repository on this machine, and the rule every write to one follows —
 * `git.py`.
 *
 * **One repository, one writer at a time.** Two tickets of a project run side by side, and
 * every fetch, worktree add, remove or prune takes a lock file in the `.git` they share. git
 * does not wait for those, it fails: “cannot lock ref”, “could not lock config file”.
 * `writing` makes the second one wait instead.
 */

import { AsyncLocalStorage } from "node:async_hooks"
import { existsSync, realpathSync } from "node:fs"
import { join, resolve } from "node:path"

import { type Result, run, type Running } from "../shell.ts"

export class GitError extends Error {}

export function git(args: readonly string[], cwd: string, options: Omit<Running, "cwd"> = {}): Promise<Result> {
  return run(["git", ...args], { ...options, cwd })
}

/** What git said against it, whichever way it said it. */
export function complaint({ err, out }: Result, otherwise = ""): string {
  return err || out || otherwise
}

/** The path as the system knows it, links followed — itself when nobody can. */
export function real(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

export function samePath(one: string, other: string): boolean {
  return real(one) === real(other)
}

// -- one writer at a time ----------------------------------------------------

/** The end of the line of each repository, by its real path. */
const lines = new Map<string, Promise<unknown>>()
/** The repositories this very piece of work already holds. */
const holding = new AsyncLocalStorage<ReadonlySet<string>>()

/**
 * `work`, alone on the repository's `.git`. Held already, it goes on: making a worktree
 * makes room by removing one.
 */
export async function writing<T>(repository: string, work: () => Promise<T>): Promise<T> {
  const key = real(repository)
  const held = holding.getStore()
  if (held?.has(key)) return work()
  const turn = (lines.get(key) ?? Promise.resolve()).then(() => holding.run(new Set([...(held ?? []), key]), work))
  const settled = turn.catch(() => undefined)
  lines.set(key, settled)
  try {
    return await turn
  } finally {
    if (lines.get(key) === settled) lines.delete(key)
  }
}

// -- names -------------------------------------------------------------------

/**
 * A repository reference cut into its path, the host first when it has one: the `origin`
 * of a clone (`git@github.com:owner/name.git`), the address of a pull request, or what a
 * project declares (`owner/name`).
 */
export function referenceParts(reference: string): string[] {
  return reference
    .trim()
    .replace(/\.git$/, "")
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^[^@/]+@/, "")
    .replace(":", "/")
    .split("/")
    .filter(Boolean)
}

/** Who a repository belongs to, lower case, from any of those shapes; "" when it does not say. */
export function ownerOf(reference: string): string {
  const [first = "", second = ""] = referenceParts(reference)
  if (!second) return ""
  // A host is the part with a dot in it; `owner/name` has none.
  return (first.includes(".") ? second : first).toLowerCase()
}

/**
 * Whether `name` is an `owner/name` that can be handed to `gh` and `git` as it is, and
 * nothing they could read as an option, a path or an address of somebody else's: a project
 * page is anybody's to edit who can edit the board.
 */
export function isRepositoryName(name: string): boolean {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/.test(name)) return false
  return ![".", ".."].includes(name.slice(name.lastIndexOf("/") + 1))
}

// -- questions ---------------------------------------------------------------

export function isRepository(path: string): boolean {
  return existsSync(join(path, ".git"))
}

export async function remoteUrl(repository: string): Promise<string> {
  const asked = await git(["remote", "get-url", "origin"], repository)
  return asked.ok ? asked.out : ""
}

export async function hasRef(repository: string, reference: string): Promise<boolean> {
  return (await git(["rev-parse", "--verify", "--quiet", reference], repository)).ok
}

/** The branch the origin declares as default, else main or master. */
export async function defaultBranch(repository: string): Promise<string> {
  const declared = await git(["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], repository)
  if (declared.ok && declared.out.includes("/")) return declared.out.slice(declared.out.lastIndexOf("/") + 1)
  for (const candidate of ["main", "master"]) if (await hasRef(repository, candidate)) return candidate
  return (await git(["rev-parse", "--abbrev-ref", "HEAD"], repository)).out || "main"
}

/** The branch checked out there, "" when HEAD is on none. */
export async function currentBranch(worktree: string): Promise<string> {
  return (await git(["symbolic-ref", "--quiet", "--short", "HEAD"], worktree)).out
}

/** The commit that branch is on. */
export async function head(worktree: string): Promise<string> {
  const asked = await git(["rev-parse", "HEAD"], worktree)
  return asked.ok ? asked.out : ""
}

export async function isDirty(worktree: string): Promise<boolean> {
  return Boolean((await git(["status", "--porcelain"], worktree)).out)
}

/** Does HEAD carry that commit — is the branch on top of it? */
export async function contains(worktree: string, ancestor: string): Promise<boolean> {
  return (await git(["merge-base", "--is-ancestor", ancestor, "HEAD"], worktree)).ok
}

const counted = ({ ok, out }: Result): number | null => (ok && /^\d+$/.test(out) ? Number(out) : null)

export async function commitsAhead(worktree: string, base: string): Promise<number> {
  for (const reference of [`origin/${base}`, base]) {
    const count = counted(await git(["rev-list", "--count", `${reference}..HEAD`], worktree))
    if (count !== null) return count
  }
  return 0
}

/**
 * Commits of this worktree that no remote holds: what it is asked before it is thrown away.
 * Null when git cannot say, which nobody reads as “nothing to lose”.
 */
export async function unpushed(worktree: string): Promise<number | null> {
  return counted(await git(["rev-list", "--count", "HEAD", "--not", "--remotes"], worktree))
}

/**
 * The commits and the changes of a worktree about to be thrown away. `commitsAhead` and
 * `isDirty` read a git that fails as “nothing”: fine for a report, not for deciding to
 * delete. Here a failure stops the ticket, with its reason.
 */
export async function heldWork(worktree: string, base: string): Promise<{ ahead: number; dirty: boolean }> {
  const hint = "  ponos clean --force   removes it, and says so when it would not"
  let ahead: number | null = null
  let why = ""
  for (const reference of [`origin/${base}`, base]) {
    const asked = await git(["rev-list", "--count", `${reference}..HEAD`], worktree)
    ahead = counted(asked)
    if (ahead !== null) break
    why = complaint(asked, "git rev-list failed")
  }
  if (ahead === null) throw new GitError(`${worktree} cannot be checked for commits of its own: ${why}\n${hint}`)
  const status = await git(["status", "--porcelain"], worktree)
  if (!status.ok) {
    const said = complaint(status, "git status failed")
    throw new GitError(`${worktree} cannot be checked for uncommitted changes: ${said}\n${hint}`)
  }
  return { ahead, dirty: Boolean(status.out) }
}

/**
 * What the branch changes against its base, from where the two parted: what landed on the
 * base meanwhile is not read as the branch taking it away. "" when git cannot say.
 */
export async function branchDiff(worktree: string, base: string, options = ["--stat", "--patch"]): Promise<string> {
  for (const reference of [`origin/${base}`, base]) {
    const diff = await git(["diff", "--no-color", ...options, `${reference}...HEAD`], worktree)
    if (diff.ok) return diff.out
  }
  return ""
}

export function diffStat(worktree: string, base: string): Promise<string> {
  return branchDiff(worktree, base, ["--stat=100"])
}

/**
 * The branch an earlier attempt at a ticket left, found by its short id. A branch is named
 * after the title as well, and a title is edited between two attempts: asked for by its new
 * name, it was a new one, the earlier commits left aside. Local first, where unpushed work
 * is; the newest when there are several.
 */
export async function ticketBranch(repository: string, prefix: string, short: string): Promise<string> {
  if (!existsSync(repository)) return ""
  for (const space of ["refs/heads/", "refs/remotes/origin/"]) {
    const pattern = `${space}${prefix}*-${short}`
    const found = await git(["for-each-ref", "--sort=-committerdate", "--format=%(refname)", pattern], repository)
    const first = found.out.split("\n").find((line) => line.startsWith(space))
    if (found.ok && first) return first.slice(space.length)
  }
  return ""
}

/**
 * The local branches holding commits made since then that no remote has, and their files:
 * what a session given no branch committed anyway. Those under `skip`, the runner's own
 * prefix, are the code tickets running beside it. A report, never a reason to fail one.
 */
export async function localCommits(repository: string, since: Date, skip = ""): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>()
  const listed = await git(["for-each-ref", "--format=%(refname:short)", "refs/heads"], repository)
  if (!listed.ok) return found
  for (const branch of listed.out.split("\n").filter(Boolean)) {
    if (skip && branch.startsWith(skip)) continue
    const moment = `--since=${since.toISOString().replace(/\.\d+Z$/, "+00:00")}`
    const log = await git(["log", branch, "--not", "--remotes", moment, "--name-only", "--format="], repository)
    const files = [...new Set(log.out.split("\n").map((line) => line.trim()))].filter(Boolean)
    if (log.ok && files.length > 0) found.set(branch, files)
  }
  return found
}

/**
 * An identity for git on a machine that has none, nothing on one that has. A rebase writes
 * commits, and git refuses to where it cannot tell who is writing: that failure then reads
 * as a branch that would not merge.
 */
export async function identity(worktree: string): Promise<Record<string, string>> {
  const known = await git(["config", "--get", "user.email"], worktree)
  return known.ok && known.out ? {} : OWN_IDENTITY
}

export const OWN_IDENTITY = {
  GIT_AUTHOR_NAME: "ponos",
  GIT_AUTHOR_EMAIL: "ponos@localhost",
  GIT_COMMITTER_NAME: "ponos",
  GIT_COMMITTER_EMAIL: "ponos@localhost",
}
