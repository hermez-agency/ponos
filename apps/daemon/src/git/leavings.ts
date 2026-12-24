/**
 * What is left of a worktree, and how it goes without taking anybody's work — `git.py`.
 *
 * **Two kinds of leavings, and nothing else is ever deleted here.** A *residue* has no
 * `.git`: `git worktree remove` takes that file first, and what stays is what a container
 * wrote as root. An *orphan* has a `.git` file that points at nothing: git can do nothing
 * in it, not even say whether it holds changes. A worktree git knows and a clone are
 * neither, and `discard` leaves them exactly where they are.
 */

import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"

import { privateDir, stateDir } from "@ponos/db"

import { removeWhatWeCan } from "../files.ts"
import { log } from "../log.ts"
import { absolute, run, which } from "../shell.ts"
import { complaint, defaultBranch, git, GitError, hasRef, samePath, ticketBranch } from "./repository.ts"

/** Where a directory nobody could empty is put aside, in the state. */
export const LEFTOVERS = "leftovers"
/** Small enough to pull in seconds, and it has `find`. */
const DOCKER_IMAGE = "alpine"

function kind(path: string): "file" | "directory" | "other" | "" {
  try {
    const found = lstatSync(path)
    if (found.isFile()) return "file"
    return found.isDirectory() ? "directory" : "other"
  } catch {
    return ""
  }
}

/** A directory that was a worktree and is now only what its containers wrote. */
export function isResidue(path: string): boolean {
  return kind(path) === "directory" && kind(join(path, ".git")) === ""
}

/** What a `.git` *file* names, absolute; "" for a directory, a link or anything else. */
function registrationOf(path: string): string {
  const marker = join(path, ".git")
  if (kind(marker) !== "file") return ""
  try {
    const text = readFileSync(marker, "utf8").trim()
    return text.startsWith("gitdir:") ? absolute(text.slice("gitdir:".length).trim(), path) : ""
  } catch {
    return ""
  }
}

/**
 * A worktree whose registration is gone, read off the files alone. A clone never is one;
 * nor is a submodule's checkout, whose registration names no worktree and has no
 * `commondir`.
 */
export function isOrphan(path: string): boolean {
  if (kind(path) !== "directory") return false
  const registration = registrationOf(path)
  if (!registration) return false
  if (!existsSync(registration)) return true
  const pointer = join(registration, "gitdir")
  if (!existsSync(pointer)) return kind(join(registration, "commondir")) === "file"
  try {
    return !samePath(dirname(absolute(readFileSync(pointer, "utf8").trim(), registration)), path)
  } catch {
    return false
  }
}

/** The repository an orphan's `.git` names: `<repository>/.git/worktrees/<id>`. */
function repositoryNamed(orphan: string): string {
  const registration = registrationOf(orphan)
  if (!registration || basename(dirname(registration)) !== "worktrees") return ""
  const common = dirname(dirname(registration))
  if (kind(join(common, "HEAD")) !== "file") return ""
  return basename(common) === ".git" ? dirname(common) : common
}

/**
 * The tracked files an orphan holds changed, against the ticket's branch — or why it could
 * not be compared, which stops whoever asks like a change would.
 *
 * No registration means no index: one is made for the occasion, in a temporary file. A file
 * git deleted on its way out is no loss, and what is not tracked never was anybody's work.
 */
export async function changedInOrphan(
  repository: string,
  path: string,
  base: string,
  branch: string,
): Promise<string[]> {
  let reference = ""
  for (const name of [
    `refs/heads/${branch}`,
    `refs/remotes/origin/${branch}`,
    `refs/remotes/origin/${base}`,
    `refs/heads/${base}`,
  ]) {
    if (await hasRef(repository, name)) {
      reference = name
      break
    }
  }
  if (!reference) return [`(no ${branch} nor ${base} to compare it with)`]
  const scratch = mkdtempSync(join(tmpdir(), "ponos-orphan-"))
  try {
    const environment = { GIT_INDEX_FILE: join(scratch, "index") }
    const ask = (...args: string[]) => git(["--work-tree", path, ...args], repository, { environment })
    const read = await ask("read-tree", reference)
    if (!read.ok) return [`(git read-tree ${reference}: ${complaint(read)})`]
    // Its exit code says files differ, which is the next command's to tell.
    await ask("update-index", "-q", "--refresh")
    const compared = await ask("diff-files", "--name-status")
    if (!compared.ok) return [`(git diff-files: ${complaint(compared)})`]
    return compared.out
      .split("\n")
      .filter((line) => line && !line.startsWith("D"))
      .map((line) => line.slice(line.indexOf("\t") + 1))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

/**
 * The same question from the orphan alone: its repository is the one its `.git` names, its
 * branch the one of the short id its name ends with. One whose repository is gone cannot be
 * compared with anything, and is kept.
 */
export async function orphanChanges(path: string, prefix: string, base = ""): Promise<string[]> {
  const repository = repositoryNamed(path)
  if (!repository) return ["(the repository it was a worktree of is gone)"]
  const onto = base || (await defaultBranch(repository))
  const short = basename(path).slice(basename(path).lastIndexOf("-") + 1)
  return changedInOrphan(repository, path, onto, (await ticketBranch(repository, prefix, short)) || onto)
}

/** The first files of a list, and how many more. */
export function shown(files: readonly string[]): string {
  return files.slice(0, 5).join(", ") + (files.length > 5 ? ` (+${files.length - 5})` : "")
}

/** What is still in there, for the log. */
function remaining(path: string): string {
  try {
    const found = readdirSync(path, { recursive: true, encoding: "utf8" }).map((name) => join(path, name))
    return found.length > 0 ? shown(found) : "nothing"
  } catch (error) {
    return String(error)
  }
}

const two = (value: number): string => String(value).padStart(2, "0")

/** Now, as a directory or a branch is named by it. */
export function moment(now = new Date()): string {
  const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`
  return `${day}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
}

/**
 * Get leavings out of the way: "" when they are gone, else where they were moved.
 *
 * Deleted when we can. When the files are root's, by a container that can, `find -delete`
 * run with no shell so that nothing in the directory's name is ever interpreted. With no
 * Docker, moved aside: renaming needs the right to write the parent, not the files inside.
 */
export async function discard(path: string): Promise<string> {
  if (!isResidue(path) && !isOrphan(path)) return ""
  removeWhatWeCan(path)
  if (!existsSync(path)) return ""
  log.warning(`${path} could not be deleted by this user — left: ${remaining(path)}`)
  if (which("docker")) {
    const find = ["find", "/w", "-mindepth", "1", "-delete"]
    const emptied = await run(["docker", "run", "--rm", "-v", `${path}:/w`, DOCKER_IMAGE, ...find], { timeout: 600 })
    try {
      rmdirSync(path)
      return ""
    } catch {
      const why = complaint(emptied, "no output")
      log.warning(`${path}: docker could not empty it (exit ${emptied.code}): ${why} — left: ${remaining(path)}`)
    }
  } else {
    log.warning(`${path}: no docker on this machine to empty it with`)
  }
  const target = join(privateDir(join(stateDir(), LEFTOVERS)), `${basename(path)}-${moment()}`)
  try {
    renameSync(path, target)
  } catch (error) {
    log.error(`${path} could not be moved aside to ${target}: ${String(error)}`)
    throw new GitError(`${path} cannot be emptied or moved aside — remove it by hand`)
  }
  log.warning(`${path}: directory moved aside to ${target}`)
  return target
}

/** The directories under `root` that are only residue. */
export function residues(root: string): string[] {
  if (!existsSync(root)) return []
  return readdirSync(root)
    .toSorted()
    .map((name) => join(root, name))
    .filter(isResidue)
}
