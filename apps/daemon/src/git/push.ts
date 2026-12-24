/** What leaves the machine for `origin`, and what each push may move there — `git.py`. */

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"

import type { GitHub } from "../github/github.ts"
import { type Result, spoken } from "../shell.ts"
import { complaint, git, OWN_IDENTITY, remoteUrl } from "./repository.ts"

async function push(github: GitHub, worktree: string, args: readonly string[]): Promise<Result> {
  const environment = await github.environment(await remoteUrl(worktree))
  return git(["push", ...args], worktree, { environment })
}

/**
 * Push the ticket's branch, forced only when its history was replayed from an earlier
 * attempt — and then `--force-with-lease`, which still refuses if origin has moved since the
 * fetch the run started with.
 */
export function pushBranch(github: GitHub, worktree: string, branch: string, { replayed = false } = {}): Promise<Result> {
  return push(github, worktree, ["--set-upstream", ...(replayed ? ["--force-with-lease"] : []), "origin", branch])
}

/**
 * Push HEAD onto `branch`, on a lease on the very commit it was replayed from: a branch
 * somebody pushed to since is refused, and their commits stay. Why it could not, or "".
 */
export async function pushLeased(github: GitHub, worktree: string, branch: string, was: string): Promise<string> {
  const lease = `--force-with-lease=${branch}:${was}`
  const pushed = await push(github, worktree, [lease, "origin", `HEAD:refs/heads/${branch}`])
  if (pushed.ok) return ""
  const said = spoken(pushed.err, pushed.out)
  // The line that names the refusal: git ends on “failed to push some refs”, which says nothing.
  return said.find((line) => line.includes("rejected]")) ?? said.at(-1) ?? `git push ${branch} failed`
}

/** Was that push refused because somebody else pushed to the branch first? */
export function pushedOver(failure: string): boolean {
  return /stale info|fetch first|non-fast-forward/i.test(failure)
}

/**
 * Put HEAD on a branch of its own, for somebody to look at: what a resolution that stopped
 * halfway leaves. The name carries the commit, so nothing is ever forced.
 */
export async function pushAside(github: GitHub, worktree: string, name: string): Promise<string> {
  const pushed = await push(github, worktree, ["origin", `HEAD:refs/heads/${name}`])
  return pushed.ok ? "" : complaint(pushed, `git push ${name} failed`)
}

/**
 * Put those files on origin, alone in a commit with no parent, under `refs/ponos/<name>`:
 * GitHub's API takes no picture for a comment, but shows any file of a repository by commit.
 * Built from a throwaway index, so that neither the branch nor its worktree is touched, and
 * outside `refs/heads/`, so that no CI starts on it. The commit, or "".
 */
export async function pushPictures(
  github: GitHub,
  worktree: string,
  name: string,
  files: readonly string[],
): Promise<string> {
  const scratch = mkdtempSync(join(tmpdir(), "ponos-pictures-"))
  try {
    const environment = { GIT_INDEX_FILE: join(scratch, "index") }
    for (const path of files) {
      const blob = await git(["hash-object", "-w", "--", path], worktree)
      if (!blob.ok) return ""
      const entry = `100644,${blob.out},${basename(path)}`
      const added = await git(["update-index", "--add", "--cacheinfo", entry], worktree, { environment })
      if (!added.ok) return ""
    }
    const tree = await git(["write-tree"], worktree, { environment })
    if (!tree.ok) return ""
    const commit = await git(["commit-tree", tree.out, "-m", `ponos: pictures for ${name}`], worktree, {
      environment: OWN_IDENTITY,
    })
    if (!commit.ok) return ""
    const pushed = await push(github, worktree, ["--force", "origin", `${commit.out}:refs/ponos/${name}`])
    return pushed.ok ? commit.out : ""
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
