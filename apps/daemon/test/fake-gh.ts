/**
 * The `gh` of a case: a GitHub kept in one file, whose pull requests are merged for real in
 * the case's bare remote. `gh.ts` writes that file and puts this first in the `PATH`.
 */

import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

export interface Pull {
  state: "OPEN" | "MERGED" | "CLOSED"
  branch: string
  base: string
  title: string
  body: string
  comments: string[]
  /** What its merges are refused with, one after the other; then they go through. */
  refuses: string[]
  /** What was written on it, as GitHub's API lists it. */
  reviews: Record<string, unknown>[]
  lines: Record<string, unknown>[]
  /** What was answered under its line comments. */
  replies: { to: string; body: string }[]
}

export interface Check {
  name: string
  /** `once` is red until it is run again; a file makes it red for as long as it holds that text. */
  red?: "always" | "once" | { file: string; holds: string }
  pending?: boolean
  /** Red on the base too, whatever the base holds. */
  onBase?: boolean
}

export interface Hub {
  remote: string
  pulls: Record<string, Pull>
  checks: Check[]
  /** What GitHub leaves on a job it never started. */
  annotation: string
  /** Whether asking the jobs to run again gets them started. */
  starts: boolean
  log: string
  offline: boolean
  /** Does the base want branches up to date before a merge? */
  strict: boolean
  /** The commits whose jobs were asked to run again. */
  reran: string[]
  calls: string[][]
}

function main([file = "", ...args]: string[]): void {
  const hub: Hub = JSON.parse(readFileSync(file, "utf8"))
  hub.calls.push(args)
  const answer = hub.offline ? { code: 1, err: "error connecting to api.github.com" } : answered(hub, args)
  writeFileSync(file, JSON.stringify(hub))
  process.stdout.write(answer.out ?? "")
  process.stderr.write(answer.err ?? "")
  process.exitCode = answer.code ?? 0
}

interface Answer {
  out?: string
  err?: string
  code?: number
}

function git(hub: Hub, ...args: string[]): string {
  const env = { ...process.env, GIT_AUTHOR_NAME: "hub", GIT_AUTHOR_EMAIL: "h@h", GIT_COMMITTER_NAME: "hub", GIT_COMMITTER_EMAIL: "h@h" }
  return execFileSync("git", ["--git-dir", hub.remote, ...args], { encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] }).trim()
}

function succeeds(hub: Hub, ...args: string[]): boolean {
  try {
    git(hub, ...args)
    return true
  } catch {
    return false
  }
}

const jobLink = (index: number): string => `https://github.com/x/y/actions/runs/7/job/${index + 1}`

function bucket(hub: Hub, check: Check, commit: string, onBase: boolean): string {
  if (check.pending) return "pending"
  if (hub.annotation) return "fail"
  if (check.onBase) return "fail"
  if (check.red === "always" || (check.red === "once" && !hub.reran.includes(commit))) return onBase ? "pass" : "fail"
  if (typeof check.red !== "object") return "pass"
  try {
    return git(hub, "show", `${commit}:${check.red.file}`).includes(check.red.holds) ? "fail" : "pass"
  } catch {
    return "pass"
  }
}

function answered(hub: Hub, args: string[]): Answer {
  const said = args.join(" ")
  const option = (name: string): string => args[args.indexOf(name) + 1] ?? ""
  if (said.startsWith("pr create")) return create(hub, option)
  if (said.startsWith("run rerun")) return rerun(hub)
  if (said.startsWith("run view")) return { out: hub.log }
  if (said.startsWith("api") && said.includes("/annotations")) return { out: hub.annotation }
  if (said.startsWith("api") && said.includes("/check-runs?")) {
    const base = /commits\/(.+)\/check-runs/.exec(said)?.[1] ?? "main"
    const commit = git(hub, "rev-parse", base)
    const red = hub.checks.flatMap((one, index) => (bucket(hub, one, commit, true) === "fail" ? [`${one.name}\t${jobLink(index)}`] : []))
    return { out: red.join("\n") }
  }
  const written = /repos\/(.+)\/pulls\/(\d+)\/(reviews|comments)(?:\/(\d+)\/replies)?/.exec(said)
  if (said.startsWith("api") && written) return talk(hub, option, written)
  // Named by its address, or by the branch `gh` is run on.
  const url = args.find((one) => one.startsWith("https://")) ?? openOn(hub, here())
  const pull = hub.pulls[url]
  if (!pull) return { code: 1, err: `no pull request found: ${said}` }
  if (said.startsWith("pr comment")) {
    pull.comments.push(option("--body"))
    return {}
  }
  if (said.startsWith("pr view --json url")) return { out: url }
  if (said.startsWith("pr view")) return view(hub, pull, option("--json"))
  if (said.startsWith("pr checks")) return checks(hub, pull, args.includes("--watch"))
  if (said.startsWith("pr merge")) return merge(hub, pull)
  return { code: 97, err: `the fake gh has no answer for: ${said}` }
}

/** The reviews of a pull request and the comments on its lines, or an answer under one of them. */
function talk(hub: Hub, option: (name: string) => string, [, repository, number, kind, to]: string[]): Answer {
  const pull = hub.pulls[`https://github.com/${repository}/pull/${number}`]
  if (!pull) return { code: 1, err: "HTTP 404: Not Found" }
  if (!to) return { out: JSON.stringify(kind === "reviews" ? pull.reviews : pull.lines) }
  pull.replies.push({ to, body: option("-f").replace(/^body=/, "") })
  return { out: "{}" }
}

const here = (): string => execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim()
/** The address of the pull request open on that branch, or "". */
const openOn = (hub: Hub, branch: string): string =>
  Object.entries(hub.pulls).find(([, pull]) => pull.branch === branch && pull.state === "OPEN")?.[0] ?? ""

function create(hub: Hub, option: (name: string) => string): Answer {
  const branch = here()
  if (!succeeds(hub, "rev-parse", "--verify", branch)) return { code: 1, err: "the branch was never pushed" }
  const already = openOn(hub, branch)
  if (already) return { code: 1, err: `a pull request for branch "${branch}" into branch "main" already exists:\n${already}` }
  const url = `https://github.com/x/y/pull/${Object.keys(hub.pulls).length + 1}`
  hub.pulls[url] = { state: "OPEN", branch, base: option("--base"), title: option("--title"), body: option("--body"), comments: [], refuses: [], reviews: [], lines: [], replies: [] }
  return { out: `${url}\n` }
}

function rerun(hub: Hub): Answer {
  for (const { state, branch } of Object.values(hub.pulls)) if (state === "OPEN") hub.reran.push(git(hub, "rev-parse", branch))
  if (hub.starts) hub.annotation = ""
  return {}
}

/** GitHub's own reading of a pull request against its base, out of the real branches. */
function mergeable(hub: Hub, { branch, base }: Pull): string {
  if (!succeeds(hub, "merge-tree", "--write-tree", base, branch)) return "CONFLICTING DIRTY"
  return hub.strict && !succeeds(hub, "merge-base", "--is-ancestor", base, branch) ? "MERGEABLE BEHIND" : "MERGEABLE CLEAN"
}

function view(hub: Hub, pull: Pull, field: string): Answer {
  if (field === "state") return { out: pull.state }
  if (field === "body") return { out: pull.body }
  if (field === "headRefOid") return { out: git(hub, "rev-parse", pull.branch) }
  if (field === "headRefName,baseRefName") return { out: `${pull.branch} ${pull.base}` }
  if (field === "mergeable,mergeStateStatus") return { out: mergeable(hub, pull) }
  if (field === "body,commits") return { out: JSON.stringify({ body: pull.body, commits: [{ messageHeadline: pull.title, messageBody: "" }] }) }
  return { code: 97, err: `the fake gh knows no field ${field}` }
}

function checks(hub: Hub, { branch }: Pull, watched: boolean): Answer {
  const commit = git(hub, "rev-parse", branch)
  const listed = hub.checks.map((one, index) => ({ name: one.name, bucket: bucket(hub, one, commit, false), link: jobLink(index) }))
  if (listed.length === 0) return { code: 1, err: `no checks reported on the '${branch}' branch` }
  const red = listed.some((one) => one.bucket === "fail")
  const running = listed.some((one) => one.bucket === "pending")
  // 124 is what the runner reads when its patience ran out before the jobs did.
  if (watched) return { code: red ? 1 : running ? 124 : 0 }
  return { code: red ? 1 : running ? 8 : 0, out: JSON.stringify(listed) }
}

/** A squash, made in the bare remote itself: what lands on the base is what a clone fetches. */
function merge(hub: Hub, pull: Pull): Answer {
  const refusal = pull.refuses.shift()
  if (refusal) return { code: 1, err: refusal }
  const state = mergeable(hub, pull)
  if (state.startsWith("CONFLICTING")) return { code: 1, err: "Pull Request has merge conflicts" }
  if (state.endsWith("BEHIND")) return { code: 1, err: "the head branch is not up to date with the base branch" }
  const [tree = ""] = git(hub, "merge-tree", "--write-tree", pull.base, pull.branch).split("\n")
  const landed = git(hub, "commit-tree", tree, "-p", pull.base, "-m", pull.title)
  git(hub, "update-ref", `refs/heads/${pull.base}`, landed)
  pull.state = "MERGED"
  return {}
}

main(process.argv.slice(2))
