/** The projects: each one of the board, found on this machine and reachable — `health/projects.py`. */

import { statSync } from "node:fs"
import { basename } from "node:path"

import { defaultBranch, git, ownerOf, referenceParts, remoteUrl } from "../git/repository.ts"
import { ciAtPush } from "../github/checks.ts"
import type { DeclaredProject } from "./board.ts"
import { check, firstLineOf, fix, type HealthCheck, type HealthDesk, PROBE_TIMEOUT } from "./check.ts"
import { repositoryOf, rightsOn } from "./github.ts"

type Asked = Pick<HealthDesk, "apps" | "config" | "github" | "resolver">

export async function projectChecks(desk: Omit<Asked, "config">, project: DeclaredProject): Promise<HealthCheck[]> {
  const { id, name, path: declared, repository } = project
  const params = { project: name }
  const copy = "Local copy of {{project}}"
  const path = await desk.resolver.locate({ path: declared, github: repository, page: id })
  if (path === null) {
    if (repository) {
      const said = "No local copy of {{project}} yet: it is cloned when its first ticket starts."
      return [check("projects.path", "warn", copy, said, { params })]
    }
    return [
      check("projects.path", "error", copy, "The path of {{project}} is not a git repository: {{path}}.", {
        params: { ...params, path: declared },
        cause: "The folder was moved or deleted, or the Path property is mistyped.",
        steps: ["Correct the Path property of the project, or give its Repository so it can be cloned."],
      }),
    ]
  }
  const found = [check("projects.path", "ok", copy, "{{project}} is in {{path}}.", { params: { ...params, path } })]
  const title = "Remote of {{project}}"
  const remote = await remoteUrl(path)
  if (!remote) {
    const none = check("projects.remote", "error", title, "{{project}} has no origin remote.", {
      params,
      cause: "Without it nothing can be pushed and no pull request opened.",
      steps: ["In the repository, run `git remote add origin <url>`."],
    })
    return [...found, none]
  }
  const probe = await git(["ls-remote", "--exit-code", "origin", "HEAD"], path, { timeout: PROBE_TIMEOUT })
  found.push(
    probe.ok
      ? check("projects.remote", "ok", title, "The remote of {{project}} answers.", { params })
      : check("projects.remote", "error", title, "The remote of {{project}} cannot be reached.", {
          params,
          evidence: firstLineOf(probe.err || probe.out),
          cause: "No network, a repository that moved, or credentials git does not have.",
          steps: ["In the repository, run `git ls-remote origin` and fix what it prints."],
        }),
    await branchCheck(project, path, probe.ok),
  )
  const { owner, repository: named } = repositoryOf(remote)
  if (named && probe.ok) found.push(await rightsOn(desk, named, owner))
  return found
}

async function branchCheck({ id, name }: DeclaredProject, path: string, answers: boolean): Promise<HealthCheck> {
  const title = "Default branch of {{project}}"
  const params = { project: name, branch: await defaultBranch(path) }
  if ((await git(["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], path)).ok) {
    return check("projects.branch", "ok", title, "{{project}} starts from {{branch}}.", { params })
  }
  const confirm = "Ask the origin of {{project}} for its default branch (git remote set-head origin --auto)?"
  return check(
    "projects.branch",
    "warn",
    title,
    "The default branch of {{project}} is not known: {{branch}} is assumed.",
    {
      params,
      cause: "The clone never recorded which branch the origin treats as its default.",
      steps: ["In the repository, run `git remote set-head origin --auto`."],
      fix: answers ? fix("project_branch", "Configure", confirm, [name], id) : null,
    },
  )
}

/** As many repositories asked at once: each asks GitHub two things. */
const AT_ONCE = 8

/**
 * The folder the repositories are looked for in, and each one found there, on the board or
 * not: a base whose CI never runs at push breaks silently, and the first pull request to find
 * it red is the one that pays.
 */
export async function workspaceChecks(desk: Asked): Promise<HealthCheck[]> {
  const { workspace_root: root } = desk.config.runner
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    return [
      check("projects.workspace", "error", "Workspace folder", "{{root}} does not exist (runner.workspace_root).", {
        params: { root },
        steps: ["Create it: `mkdir -p {{root}}`, or pick another folder in the console's first connection."],
      }),
    ]
  }
  const repositories = (await desk.resolver.repositories()).toSorted()
  const params = { root, count: String(repositories.length) }
  const found = [
    check("projects.workspace", "ok", "Workspace folder", "{{root}}: {{count}} repositories found.", { params }),
  ]
  for (let at = 0; at < repositories.length; at += AT_ONCE) {
    const asked = repositories.slice(at, at + AT_ONCE).map((repository) => localRepository(desk, repository))
    found.push(...(await Promise.all(asked)).flat())
  }
  return found
}

async function localRepository({ apps, github }: Asked, path: string): Promise<HealthCheck[]> {
  const found: HealthCheck[] = []
  const base = await defaultBranch(path)
  const ran = await ciAtPush(github, path, base)
  if (ran === "none" || ran === "skipped") {
    const said =
      ran === "none"
        ? "{{base}} has no CI run at push: a red base would go unseen."
        : "{{base}} has only skipped CI runs at push: a red base would go unseen."
    found.push(check("projects.ci", "warn", "CI of {{repository}}", said, { params: { repository: basename(path), base } }))
  }
  const remote = await remoteUrl(path)
  const repository = remote.includes(".") ? referenceParts(remote).slice(1, 3).join("/") : ""
  if (repository && (await apps.covers(repository, ownerOf(remote))) === false) {
    // The runner falls back on `gh` there, which a machine connected through the App may well
    // not have signed in.
    found.push(
      check("github.reach", "warn", "GitHub App on {{repository}}", "{{repository}} is not reached by the GitHub App.", {
        params: { repository },
        steps: ["Add the repository to the App's installation on GitHub."],
      }),
    )
  }
  return found
}
