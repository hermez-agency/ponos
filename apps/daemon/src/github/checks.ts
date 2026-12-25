/**
 * What GitHub says of a pull request's checks — `github_checks.py`.
 *
 * A verdict that arrives late, read again and again, run a second time when red, compared
 * with the base's own before the pull request is blamed, and that GitHub sometimes never
 * even started. The merge lives here too: nothing is merged while a job is red or running,
 * so merging is the first thing that reads the checks.
 */

import { existsSync } from "node:fs"
import { join } from "node:path"

import { complaint, defaultBranch, GitError, referenceParts, remoteUrl } from "../git/repository.ts"
import { seconds, spoken, TIMED_OUT } from "../shell.ts"
import { fields, type GitHub, parsed, rows, text } from "./github.ts"
import { unsigned } from "./signature.ts"

/** The buckets `gh pr checks` sorts what GitHub says into. */
export interface Check {
  name: string
  bucket: string
  link: string
}

/** How long is left to GitHub, in seconds: a test leaves none. */
export const PATIENCE = {
  /** To register the checks of a push: asked at once, a repository with CI reads as one without. */
  appear: 60,
  between: 10,
  /** To put a job asked to run again back in the queue: read at once, the old verdict stands. */
  rerun: 20,
}

export const isRed = ({ bucket }: Pick<Check, "bucket">): boolean => bucket === "fail" || bucket === "cancel"
const names = (checks: readonly Check[]): string[] =>
  [...new Set(checks.map((one) => one.name).filter(Boolean))].toSorted()

/** For a `gh` too old to say them in buckets; anything not named here is still running. */
const BUCKETS: Readonly<Record<string, string>> = {
  SUCCESS: "pass",
  SKIPPED: "skipping",
  NEUTRAL: "skipping",
  FAILURE: "fail",
  ERROR: "fail",
  TIMED_OUT: "fail",
  ACTION_REQUIRED: "fail",
  STARTUP_FAILURE: "fail",
  CANCELLED: "cancel",
}

/**
 * The checks of a pull request, whatever the exit code: `gh` answers 1 when one failed, and
 * the list it printed is what was asked for. None when it cannot say, which nobody reads as
 * green.
 */
export async function checksOf(github: GitHub, url: string, timeout = 60): Promise<Check[]> {
  const said = await github.gh(url, ["pr", "checks", url, "--json", "name,bucket,link"], { timeout })
  if (`${said.err}\n${said.out}`.includes("unknown flag")) return rolledUp(github, url, timeout)
  return rows(parsed(said.out)).map((one) => ({
    name: text(one["name"]),
    bucket: text(one["bucket"]),
    link: text(one["link"]),
  }))
}

/** `pr checks --json` came with gh 2.48, and Ubuntu ships 2.46: the same, in GitHub's own words. */
async function rolledUp(github: GitHub, url: string, timeout: number): Promise<Check[]> {
  const said = fields(await github.json(url, ["pr", "view", url, "--json", "statusCheckRollup"], { timeout }))
  return rows(said["statusCheckRollup"]).map((one) => {
    const status = one["__typename"] === "StatusContext"
    const verdict = status ? one["state"] : one["status"] === "COMPLETED" ? one["conclusion"] : ""
    return {
      name: text(status ? one["context"] : one["name"]),
      bucket: BUCKETS[text(verdict).toUpperCase()] ?? "pending",
      link: text(status ? one["targetUrl"] : one["detailsUrl"]),
    }
  })
}

async function redChecks(github: GitHub, url: string): Promise<Check[]> {
  return (await checksOf(github, url)).filter(isRed)
}

/** The names of the checks that failed; none when unknown. */
export async function failingChecks(github: GitHub, url: string): Promise<string[]> {
  return names(await redChecks(github, url))
}

export type Verdict = "passed" | "failed" | "pending" | "none"

/**
 * Wait for the checks. `none`, without asking anybody, for a repository with no workflow of
 * its own or no minute to wait; `pending` when the time ran out: the merge is asked all the
 * same, and refused while one still runs.
 */
export async function waitForChecks(
  github: GitHub,
  url: string,
  { worktree, minutes }: { worktree: string; minutes: number },
): Promise<Verdict> {
  if (minutes <= 0 || !github.usable || !existsSync(join(worktree, ".github", "workflows"))) return "none"
  const started = Date.now()
  const waited = () => (Date.now() - started) / 1000
  for (;;) {
    const left = Math.floor(minutes * 60 - waited())
    if (left <= 0) return "pending"
    const said = await github.gh(url, ["pr", "checks", url, "--watch", "--interval", "20"], { timeout: left })
    if (said.ok) return "passed"
    if (said.code === TIMED_OUT) return "pending"
    if (!`${said.out}\n${said.err}`.toLowerCase().includes("no checks reported")) return "failed"
    if (waited() >= PATIENCE.appear) return "none"
    await seconds(PATIENCE.between)
  }
}

/** The host of a pull request and its `owner/name`; null for an address that names neither. */
function placeOf(url: string): { host: string; name: string; full: string } | null {
  const [host, owner, repository] = referenceParts(url)
  return host && owner && repository
    ? { host, name: `${owner}/${repository}`, full: `${host}/${owner}/${repository}` }
    : null
}

/**
 * Why GitHub never started the red jobs, or "" when they ran. An account whose payment failed
 * is red in two seconds, exactly like a failed test, and says nothing of the code: what does
 * is the annotation GitHub leaves. Only when *every* red check is such a job.
 */
export async function unstartedChecks(github: GitHub, url: string): Promise<string> {
  const red = await redChecks(github, url)
  const place = placeOf(url)
  if (red.length === 0 || !place) return ""
  let reason = ""
  for (const { link } of red) {
    const job = /\/actions\/runs\/\d+\/job\/(\d+)/.exec(link)?.[1]
    if (!job) return ""
    const asked = `repos/${place.name}/check-runs/${job}/annotations`
    const said = await github.gh(url, ["api", "--hostname", place.host, asked, "-q", ".[].message"])
    const found = said.ok ? spoken(said.out).find((line) => line.includes("was not started")) : ""
    if (!found) return ""
    reason ||= found
  }
  return reason
}

/** The runs of GitHub Actions behind the red checks: a check another app posts has none. */
function runsOf(red: readonly Check[]): string[] {
  const found = red.map(({ link }) => /\/actions\/runs\/(\d+)/.exec(link)?.[1] ?? "")
  return [...new Set(found)].filter(Boolean).toSorted()
}

/** Run the failed jobs again, and only those. Whether any was. */
export async function rerunFailedChecks(github: GitHub, url: string): Promise<boolean> {
  const place = placeOf(url)
  let started = false
  for (const one of place ? runsOf(await redChecks(github, url)) : []) {
    const said = await github.gh(url, ["run", "rerun", one, "--failed", "-R", place?.full ?? ""])
    started ||= said.ok
  }
  if (started) await seconds(PATIENCE.rerun)
  return started
}

/** The end of the failed jobs' logs, `most` characters for all of them: what went wrong is there. */
export async function failedLog(github: GitHub, url: string, most = 6000): Promise<string> {
  const place = placeOf(url)
  const runs = place ? runsOf(await redChecks(github, url)) : []
  const logs: string[] = []
  for (const one of runs) {
    const asked = ["run", "view", one, "--log-failed", "-R", place?.full ?? ""]
    const said = await github.gh(url, asked, { timeout: 120 })
    if (said.ok && said.out) logs.push(said.out.slice(-Math.floor(most / runs.length)))
  }
  return logs.join("\n\n")
}

export interface Failure {
  name: string
  /** The page of its run. */
  link: string
}

/**
 * The checks that failed on the newest commit of the base: the same one red on both is not
 * the pull request's doing. None when it cannot be asked, which leaves the red to the pull
 * request — the cautious reading.
 */
export async function baseFailures(github: GitHub, url: string, base: string): Promise<Failure[]> {
  const place = placeOf(url)
  if (!base || !place) return []
  const said = await github.gh(url, [
    "api",
    "--hostname",
    place.host,
    `repos/${place.name}/commits/${base}/check-runs?per_page=100`,
    "-q",
    '.check_runs[] | select(.conclusion == "failure" or .conclusion == "timed_out" or ' +
      '.conclusion == "cancelled") | [.name, .html_url] | @tsv',
  ])
  const found = new Map<string, string>()
  for (const line of said.ok ? spoken(said.out) : []) {
    const [name = "", link = ""] = line.split("\t")
    if (name && !found.has(name)) found.set(name, link)
  }
  return [...found].map(([name, link]) => ({ name, link })).toSorted((one, other) => (one.name < other.name ? -1 : 1))
}

export async function failingOn(github: GitHub, url: string, base: string): Promise<string[]> {
  return (await baseFailures(github, url, base)).map((one) => one.name)
}

/**
 * Whether a push to the base runs any CI: `none` and `skipped` are the two shapes of a base
 * nobody watches, "" when it cannot be asked.
 */
export async function ciAtPush(
  github: GitHub,
  repository: string,
  base: string,
): Promise<"" | "ran" | "none" | "skipped"> {
  const remote = await remoteUrl(repository)
  const place = placeOf(remote)
  if (!base || !place) return ""
  const filters = ["--branch", base, "--event", "push", "--limit", "20", "--json", "conclusion", "-R", place.full]
  const said = await github.json(remote, ["run", "list", ...filters])
  if (!Array.isArray(said)) return ""
  if (said.length === 0) return "none"
  return rows(said).some((one) => one["conclusion"] !== "skipped") ? "ran" : "skipped"
}

/** Why the base of that repository goes unwatched, or "" when it is watched or cannot be asked. */
export async function baseWithoutCi(github: GitHub, repository: string): Promise<string> {
  const base = await defaultBranch(repository)
  const found = await ciAtPush(github, repository, base)
  if (found === "none") return `${base} has no CI run at push — a red base would go unseen`
  if (found === "skipped") return `${base} has only skipped CI runs at push — a red base would go unseen`
  return ""
}

// -- the merge ---------------------------------------------------------------

/** A merge the runner itself refused: one of the jobs is red, or still running. */
export class ChecksNotGreen extends GitError {
  readonly state: "failed" | "pending"
  readonly names: readonly string[]

  constructor(state: "failed" | "pending", jobs: readonly string[]) {
    super(`checks ${state}: ${jobs.join(", ") || "?"}`)
    this.state = state
    this.names = jobs
  }
}

/**
 * Merge a pull request — the one outward gesture the runner makes on its own, and only
 * because it was asked twice: by the ticket having one at all, and by somebody validating it.
 *
 * **Nothing is merged while a job is red or running**, whatever GitHub would have allowed:
 * a repository whose branch is not protected would let it through. `--auto` is not used: a
 * merge that lands twenty minutes later is a merge nobody watched. What GitHub refuses is
 * thrown as it came, because the wording is the answer.
 */
export async function mergePullRequest(
  github: GitHub,
  url: string,
  { method, signed }: { method: string; signed: boolean },
): Promise<void> {
  if (!github.usable) throw new GitError("gh not found — cannot merge the pull request")
  const listed = await checksOf(github, url)
  const red = listed.filter(isRed)
  if (red.length > 0) throw new ChecksNotGreen("failed", names(red))
  const running = listed.filter((one) => one.bucket === "pending")
  if (running.length > 0) throw new ChecksNotGreen("pending", names(running))
  const flag = method === "merge" || method === "rebase" ? `--${method}` : "--squash"
  const body = flag === "--squash" && !signed ? await squashBody(github, url) : null
  const given = body === null ? [] : ["--body", body]
  const merged = await github.gh(url, ["pr", "merge", url, flag, ...given], { timeout: 300 })
  if (!merged.ok) throw new GitError(`gh pr merge: ${complaint(merged)}`)
}

/**
 * The body GitHub would give the squash commit, without Claude Code's signature; null when it
 * has none to lose, or cannot be read: GitHub then writes its own.
 */
export async function squashBody(github: GitHub, url: string): Promise<string | null> {
  const pull = fields(await github.json(url, ["pr", "view", url, "--json", "body,commits"]))
  if (Object.keys(pull).length === 0) return null
  const place = placeOf(url)
  let setting = ""
  if (place?.host === "github.com") {
    const asked = await github.gh(url, ["api", `repos/${place.name}`, "--jq", ".squash_merge_commit_message"])
    setting = asked.ok ? asked.out : ""
  }
  if (setting === "BLANK") return null
  const commits = rows(pull["commits"])
  let said: string
  if (setting === "PR_BODY") said = text(pull["body"])
  else if (commits.length === 1) said = text(commits[0]?.["messageBody"])
  else {
    said = commits
      .map((one) => [`* ${text(one["messageHeadline"])}`, text(one["messageBody"]).trim()].filter(Boolean).join("\n\n"))
      .join("\n\n")
  }
  const cleaned = unsigned(said)
  return cleaned === said ? null : cleaned
}
