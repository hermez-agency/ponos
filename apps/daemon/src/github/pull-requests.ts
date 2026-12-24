/**
 * What is asked of GitHub about a pull request itself — `git.py`, and the reads of
 * `github_checks.py` no check has a part in.
 *
 * “”, null or none always mean that the question could not be asked: `gh` missing, not
 * signed in, no network. A ticket is never moved on an answer nobody gave.
 */

import { complaint, GitError, remoteUrl } from "../git/repository.ts"
import { spoken } from "../shell.ts"
import { fields, type GitHub, rows, text } from "./github.ts"
import { unsigned } from "./signature.ts"

export type PullRequestState = "MERGED" | "OPEN" | "CLOSED"

async function view(github: GitHub, url: string, field: string, query: string): Promise<string> {
  const said = await github.gh(url, ["pr", "view", url, "--json", field, "-q", query])
  return said.ok ? said.out : ""
}

export async function pullRequestState(github: GitHub, url: string): Promise<PullRequestState | ""> {
  const said = await view(github, url, "state", ".state")
  return said === "MERGED" || said === "OPEN" || said === "CLOSED" ? said : ""
}

/** The commit its branch is at: what tells a push from a wait. */
export function pullRequestHead(github: GitHub, url: string): Promise<string> {
  return view(github, url, "headRefOid", ".headRefOid")
}

export function pullRequestBody(github: GitHub, url: string): Promise<string> {
  return view(github, url, "body", ".body")
}

/** The branch it is made from, and the one it targets; null rather than a guess. */
export async function pullRequestBranches(github: GitHub, url: string): Promise<{ branch: string; base: string } | null> {
  const said = await view(github, url, "headRefName,baseRefName", '.headRefName + " " + .baseRefName')
  const [branch, base, ...more] = said.split(/\s+/)
  return branch && base && more.length === 0 ? { branch, base } : null
}

/** What GitHub already says stands between a pull request and its merge, asked before it. */
export type Blocker = "CONFLICTING" | "BEHIND"

/**
 * The two a replay answers. "" for everything else, `UNKNOWN` included: GitHub works that out
 * lazily, and a merge asked on it reads its refusal for what it is.
 */
export async function mergeBlocker(github: GitHub, url: string): Promise<Blocker | ""> {
  const said = (await view(github, url, "mergeable,mergeStateStatus", '.mergeable + " " + .mergeStateStatus')).split(" ")
  if (said.includes("CONFLICTING") || said.includes("DIRTY")) return "CONFLICTING"
  return said.includes("BEHIND") ? "BEHIND" : ""
}

/** The files it touches, each with its lines added and removed: what a phone reads for the diff. */
export async function pullRequestFiles(
  github: GitHub,
  url: string,
  timeout = 60,
): Promise<{ path: string; additions: number; deletions: number }[]> {
  const said = fields(await github.json(url, ["pr", "view", url, "--json", "files"], { timeout }))
  return rows(said["files"])
    .map((one) => ({
      path: text(one["path"]),
      additions: Number(one["additions"] ?? 0) || 0,
      deletions: Number(one["deletions"] ?? 0) || 0,
    }))
    .filter((one) => one.path)
}

/** The address of an open pull request made from that branch. */
export async function pullRequestOn(github: GitHub, repository: string, branch: string): Promise<string> {
  const asked = ["pr", "list", "--head", branch, "--state", "open", "--json", "url", "-q", ".[0].url"]
  const said = await github.gh(await remoteUrl(repository), asked, { cwd: repository })
  return said.ok ? said.out : ""
}

export async function commentPullRequest(github: GitHub, url: string, body: string): Promise<boolean> {
  return (await github.gh(url, ["pr", "comment", url, "--body", body.slice(0, 60_000)])).ok
}

/**
 * Open the pull request and return its address; opening it merges nothing. `signed` false is
 * `[claude] attribution` off: the description goes out without Claude Code's signature, and
 * so does the one of a pull request the branch already had.
 */
export async function openPullRequest(
  github: GitHub,
  worktree: string,
  { title, body, base, signed }: { title: string; body: string; base: string; signed: boolean },
): Promise<string> {
  if (!github.usable) throw new GitError("gh not found — cannot open the pull request")
  const remote = await remoteUrl(worktree)
  const asked = ["pr", "create", "--base", base, "--title", title, "--body", signed ? body : unsigned(body)]
  const opened = await github.gh(remote, asked, { cwd: worktree, timeout: 180 })
  if (opened.ok) return spoken(opened.out).findLast((line) => line.startsWith("http")) ?? opened.out
  const existing = await github.gh(remote, ["pr", "view", "--json", "url", "-q", ".url"], { cwd: worktree })
  if (existing.ok && existing.out.startsWith("http")) {
    if (!signed) await unsignPullRequest(github, existing.out)
    return existing.out
  }
  throw new GitError(`gh pr create: ${complaint(opened)}`)
}

/** Take Claude Code's signature out of a description somebody else than the runner wrote. */
export async function unsignPullRequest(github: GitHub, url: string): Promise<boolean> {
  const said = await pullRequestBody(github, url)
  const cleaned = unsigned(said)
  return cleaned !== said && (await github.gh(url, ["pr", "edit", url, "--body", cleaned])).ok
}

/**
 * What GitHub says when the merge is refused *because the branch is no longer on top of its
 * base*: the one refusal a rebase answers.
 */
const BEHIND = [
  "not mergeable",
  "merge conflict",
  "base branch was modified",
  "head branch is out of date",
  "not up to date",
]

/** “policy” is a base that forbids this merge, not one that has moved. */
export function isBehind(refusal: unknown): boolean {
  const said = (refusal instanceof Error ? refusal.message : String(refusal)).toLowerCase()
  return BEHIND.some((wording) => said.includes(wording)) && !said.includes("policy")
}
