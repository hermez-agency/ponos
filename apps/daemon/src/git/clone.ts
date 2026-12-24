import { mkdirSync } from "node:fs"
import { dirname } from "node:path"

import type { GitHub } from "../github/github.ts"
import { run, spoken } from "../shell.ts"
import { GitError, isRepositoryName } from "./repository.ts"

/**
 * Fetch `owner/name` into a folder this machine does not have yet: through `gh` when it is
 * there, which already knows how to reach a private repository. Ten minutes, for a whole
 * history over a domestic line.
 */
export async function clone(github: GitHub, repository: string, into: string): Promise<void> {
  if (!isRepositoryName(repository)) {
    throw new GitError(`'${repository}' is not a GitHub repository name, owner/name — not cloned`)
  }
  mkdirSync(dirname(into), { recursive: true })
  // `--` before the name, whatever it was checked against: past it, nothing is an option.
  const done = github.usable
    ? await github.gh(repository, ["repo", "clone", "--", repository, into], { timeout: 600 })
    : await run(["git", "clone", "--", `https://github.com/${repository}.git`, into], {
        timeout: 600,
        environment: await github.environment(repository),
      })
  if (!done.ok) {
    const why = spoken(done.err, done.out).at(-1) ?? "no reason given"
    throw new GitError(`${repository} could not be cloned into ${into} — ${why}`)
  }
}
