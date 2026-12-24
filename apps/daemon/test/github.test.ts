import { mkdirSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, test } from "vitest"

import {
  baseFailures,
  ChecksNotGreen,
  checksOf,
  ciAtPush,
  failedLog,
  failingChecks,
  failingOn,
  mergePullRequest,
  PATIENCE,
  rerunFailedChecks,
  unstartedChecks,
  waitForChecks,
} from "../src/github/checks.ts"
import {
  mergeBlocker,
  openPullRequest,
  pullRequestBranches,
  pullRequestFiles,
  pullRequestHead,
  pullRequestState,
  unsignPullRequest,
} from "../src/github/pull-requests.ts"
import { unsigned } from "../src/github/signature.ts"
import { type Answer, fake, folder, github, machine, repository, sh } from "./support.ts"

const PULL = "https://github.com/x/y/pull/1"
const SIGNED = "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"

const answering = (...answers: Answer[]) => {
  const on = machine()
  return { on, gh: fake(on, "gh", answers) }
}
const listed = (...checks: [name: string, bucket: string, link?: string][]): Answer => ({
  when: "pr checks",
  // Exit 1, as gh answers with a check red, and the list printed all the same.
  code: 1,
  out: JSON.stringify(checks.map(([name, bucket, link = ""]) => ({ name, bucket, link }))),
})
const job = (run: number, id: number): string => `https://github.com/x/y/actions/runs/${run}/job/${id}`

describe("whose account a command goes out under", () => {
  test("the one its owner names, in the environment and never among the arguments", async () => {
    const { gh } = answering({ when: "auth token --user dev", out: "gho-secret\n" }, { when: "pr view", out: "OPEN" })
    const two = github({ accounts: { northwind: "dev" } })
    expect(await pullRequestState(two, "https://github.com/Northwind/site/pull/3")).toBe("OPEN")
    await pullRequestState(two, PULL)
    expect(gh.calls().map((call) => call.token)).toEqual(["", "gho-secret", ""])
    expect(gh.calls().flatMap((call) => call.args)).not.toContain("gho-secret")
  })

  test("an account nobody logged in is whoever is active, and no failure", async () => {
    answering({ when: "auth token", code: 1 })
    expect(await github({ accounts: { x: "nobody" } }).environment("x/y")).toEqual({})
  })

  test("a token of the machine's own comes first", async () => {
    answering()
    const granted = github({ accounts: { x: "dev" }, grants: { forOwner: (owner) => Promise.resolve(`for-${owner}`) } })
    expect(await granted.environment("x/y")).toMatchObject({ GH_TOKEN: "for-x", GITHUB_TOKEN: "for-x" })
  })

  test("what is published goes out masked", async () => {
    const { gh } = answering({ when: "pr view", out: "" })
    await github({ mask: (said) => said.replace("s3cret", "***") }).gh("x/y", ["pr", "view", "s3cret"])
    expect(gh.calls()[0]?.args.at(-1)).toBe("***")
  })
})

describe("a pull request, read", () => {
  test("nothing is an answer without gh, or from one that fails", async () => {
    machine()
    expect(await pullRequestState(github(), PULL)).toBe("")
    await expect(mergePullRequest(github(), PULL, { method: "squash", signed: true })).rejects.toThrow("gh not found")
    answering({ when: "", code: 1, err: "no network" })
    expect([await pullRequestHead(github(), PULL), await pullRequestBranches(github(), PULL)]).toEqual(["", null])
    expect([await mergeBlocker(github(), PULL), await failingChecks(github(), PULL)]).toEqual(["", []])
  })

  test("a state GitHub does not have is no answer", async () => {
    answering({ when: "pr view", out: "SOMETHING" })
    expect(await pullRequestState(github(), PULL)).toBe("")
  })

  test("only what a replay answers stands in its way", async () => {
    const { gh } = answering()
    const said = async (out: string) => {
      gh.answer([{ when: "pr view", out }])
      return mergeBlocker(github(), PULL)
    }
    expect(await said("CONFLICTING DIRTY")).toBe("CONFLICTING")
    expect(await said("MERGEABLE BEHIND")).toBe("BEHIND")
    for (const nothing of ["UNKNOWN UNKNOWN", "MERGEABLE BLOCKED", "MERGEABLE CLEAN"]) expect(await said(nothing)).toBe("")
  })

  test("its files come with their lines, and none when gh cannot say", async () => {
    const files = [{ path: "src/a.py", additions: 12, deletions: 3 }, { path: "", additions: 1, deletions: 1 }]
    const { gh } = answering({ when: "--json files", out: JSON.stringify({ files }) })
    expect(await pullRequestFiles(github(), PULL)).toEqual([files[0]])
    gh.answer([{ when: "", out: "not json" }])
    expect(await pullRequestFiles(github(), PULL)).toEqual([])
  })
})

const runs = (...conclusions: string[]) => JSON.stringify(conclusions.map((conclusion) => ({ conclusion })))

describe("the checks", () => {
  test("are read into names, and the runs behind the red ones started again once", async () => {
    const red = listed(
      ["frontend", "fail", job(36, 1)],
      ["e2e", "cancel", job(36, 2)],
      ["core", "pass", job(36, 3)],
      ["GitGuardian", "fail", "https://dashboard.gitguardian.com"],
    )
    PATIENCE.rerun = 0
    const { gh } = answering(red, { when: "run rerun" }, { when: "run view 36", out: "x".repeat(50) })
    expect(await failingChecks(github(), PULL)).toEqual(["GitGuardian", "e2e", "frontend"])
    expect(await rerunFailedChecks(github(), PULL)).toBe(true)
    expect(gh.calls().filter((call) => call.args[1] === "rerun")).toMatchObject([
      { args: ["run", "rerun", "36", "--failed", "-R", "github.com/x/y"] },
    ])
    expect(await failedLog(github(), PULL, 10)).toBe("x".repeat(10))
  })

  test("an older gh reads them from the pull request itself", async () => {
    const rollup = [
      { __typename: "CheckRun", name: "tests", status: "COMPLETED", conclusion: "FAILURE", detailsUrl: job(7, 1) },
      { __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion: "SUCCESS", detailsUrl: job(7, 2) },
      { __typename: "CheckRun", name: "image", status: "IN_PROGRESS", conclusion: "" },
      { __typename: "StatusContext", context: "deploy", state: "SUCCESS", targetUrl: "https://ci" },
    ]
    answering(
      { when: "pr checks", code: 1, err: "unknown flag: --json" },
      { when: "statusCheckRollup", out: JSON.stringify({ statusCheckRollup: rollup }) },
    )
    const read = await checksOf(github(), PULL)
    expect(read.map((one) => `${one.name} ${one.bucket}`)).toEqual(["tests fail", "lint pass", "image pending", "deploy pass"])
  })

  test("jobs never started are told from jobs that failed, only when every red one is", async () => {
    const why = "The job was not started because recent account payments have failed"
    const { gh } = answering(listed(["a", "fail", job(7, 1)], ["b", "fail", job(7, 2)]), { when: "annotations", out: why })
    expect(await unstartedChecks(github(), PULL)).toBe(why)
    gh.answer([listed(["a", "fail", job(7, 1)], ["b", "fail", "https://other"]), { when: "annotations", out: why }])
    expect(await unstartedChecks(github(), PULL)).toBe("")
    gh.answer([listed(["a", "fail", job(7, 1)]), { when: "annotations", out: "Process completed with exit code 1." }])
    expect(await unstartedChecks(github(), PULL)).toBe("")
  })

  test("what fails on the base is read off its newest commit, and unknown is nothing", async () => {
    const { gh } = answering({ when: "commits/main/check-runs", out: "lint\t\nfrontend\thttps://r/1\nfrontend\thttps://r/2" })
    expect(await baseFailures(github(), PULL, "main")).toEqual([
      { name: "frontend", link: "https://r/1" },
      { name: "lint", link: "" },
    ])
    gh.answer([])
    expect([await failingOn(github(), PULL, "main"), await failingOn(github(), PULL, "")]).toEqual([[], []])
  })

  test("are waited for only where there is a workflow, and no check is no green", async () => {
    Object.assign(PATIENCE, { appear: 0, between: 0 })
    const { gh } = answering({ when: "pr checks", code: 1, err: "no checks reported on the branch" })
    const worktree = folder()
    const wait = (minutes = 1) => waitForChecks(github(), PULL, { worktree, minutes })
    expect(await wait()).toBe("none")
    expect(gh.calls()).toEqual([])
    mkdirSync(join(worktree, ".github", "workflows"), { recursive: true })
    expect([await wait(0), await wait()]).toEqual(["none", "none"])
    gh.answer([{ when: "--watch", code: 1, out: "tests fail" }])
    expect(await wait()).toBe("failed")
    gh.answer([{ when: "--watch" }])
    expect(await wait()).toBe("passed")
  })

  test("a base whose pushes run nothing is told from one nobody could ask about", async () => {
    const { on, gh } = answering()
    const { clone } = repository(on)
    sh(clone, "remote", "set-url", "origin", "git@github.com:x/y.git")
    const said = async (answer: Answer) => {
      gh.answer([answer])
      return ciAtPush(github(), clone, "main")
    }
    expect(await said({ when: "run list", out: "[]" })).toBe("none")
    expect(await said({ when: "run list", out: runs("skipped", "skipped") })).toBe("skipped")
    expect(await said({ when: "run list", out: runs("skipped", "failure") })).toBe("ran")
    expect(await said({ when: "run list", code: 1 })).toBe("")
  })
})

const merge = (given: { method?: string; signed?: boolean } = {}) =>
  mergePullRequest(github(), PULL, { method: "squash", signed: true, ...given })

const asked = (gh: ReturnType<typeof answering>["gh"]) => gh.calls().filter((call) => call.args[1] === "merge")

describe("a merge", () => {
  test("is never asked with a job red or running, whatever GitHub would allow", async () => {
    const { gh } = answering(listed(["frontend", "fail"], ["core", "pass"]), { when: "pr merge" })
    await expect(merge()).rejects.toMatchObject({ state: "failed", names: ["frontend"] })
    gh.answer([listed(["core", "pass"], ["image", "pending"]), { when: "pr merge" }])
    await expect(merge()).rejects.toBeInstanceOf(ChecksNotGreen)
    expect(asked(gh)).toEqual([])
  })

  test("is asked with every job green or skipped, by the method configured", async () => {
    const { gh } = answering(listed(["core", "pass"], ["docs", "skipping"]), { when: "pr merge" })
    await merge()
    await merge({ method: "rebase" })
    await merge({ method: "anything" })
    expect(asked(gh).map((call) => call.args.at(-1))).toEqual(["--squash", "--rebase", "--squash"])
  })

  test("says what GitHub refused it for", async () => {
    answering(listed(), { when: "pr merge", code: 1, err: "1 approving review is required" })
    await expect(merge()).rejects.toThrow("1 approving review is required")
  })

  test("unsigned, leaves the signature out of the squash, and gives nothing when there is none", async () => {
    const { gh } = answering()
    const body = async (commits: object[], setting = "COMMIT_MESSAGES") => {
      gh.answer([
        listed(),
        { when: "pr view", out: JSON.stringify({ body: "The description.", commits }) },
        { when: "squash_merge_commit_message", out: setting },
        { when: "pr merge" },
      ])
      await merge({ signed: false })
      return asked(gh).at(-1)?.args.slice(4)
    }
    const one = [{ messageHeadline: "feat: x", messageBody: `Why it changed.\n\n${SIGNED}` }]
    expect(await body(one)).toEqual(["--body", "Why it changed."])
    const several = [{ messageHeadline: "feat: x", messageBody: SIGNED }, { messageHeadline: "fix: y", messageBody: `Because.\n\n${SIGNED}` }]
    expect(await body(several)).toEqual(["--body", "* feat: x\n\n* fix: y\n\nBecause."])
    expect(await body([{ messageHeadline: "feat: x", messageBody: "Why." }])).toEqual([])
    expect(await body(one, "BLANK")).toEqual([])
  })
})

describe("Claude Code's signature", () => {
  test("is taken out in any model and case, and nothing else", () => {
    const body =
      "Fix the header\n\nClaude Code was used to read the logs.\nCo-Authored-By: Bob <bob@example.com>\n\n" +
      `🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\n${SIGNED}\n${SIGNED.toLowerCase()}\n`
    expect(unsigned(body)).toBe(
      "Fix the header\n\nClaude Code was used to read the logs.\nCo-Authored-By: Bob <bob@example.com>\n",
    )
    expect(unsigned("Summary\n\nGenerated with Claude Code\n\n## Review\nok")).toBe("Summary\n\n## Review\nok")
    const untouched = "Nothing here\n\n\n\nCo-Authored-By: Ann <ann@example.com>\n"
    expect(unsigned(untouched)).toBe(untouched)
  })

  test("stays out of a pull request opened unsigned, and of one already there", async () => {
    const { on, gh } = answering({ when: "pr create", out: `${PULL}\n` })
    const { clone } = repository(on)
    const opening = { title: "x", body: `Did it.\n\n${SIGNED}\n`, base: "main" }
    expect(await openPullRequest(github(), clone, { ...opening, signed: false })).toBe(PULL)
    await openPullRequest(github(), clone, { ...opening, signed: true })
    expect(gh.calls().map((call) => call.args.at(-1))).toEqual(["Did it.\n", opening.body])
    gh.answer([
      { when: "pr create", code: 1, err: "already exists" },
      { when: "--json url", out: PULL },
      { when: "--json body", out: `Done.\n\n${SIGNED}` },
      { when: "pr edit" },
    ])
    expect(await openPullRequest(github(), clone, { ...opening, signed: false })).toBe(PULL)
    expect(gh.calls().at(-1)?.args).toEqual(["pr", "edit", PULL, "--body", "Done."])
    gh.answer([{ when: "--json body", out: "Clean." }])
    expect(await unsignPullRequest(github(), PULL)).toBe(false)
  })

  test("a pull request GitHub refuses is thrown as it came", async () => {
    const { on } = answering({ when: "pr create", code: 1, err: "No commits between main and x" }, { when: "", code: 1 })
    const { clone } = repository(on)
    const opening = { title: "x", body: "", base: "main", signed: true }
    await expect(openPullRequest(github(), clone, opening)).rejects.toThrow("No commits between")
  })
})
