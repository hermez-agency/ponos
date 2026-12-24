/**
 * What a session is given of a GitHub App — `github_app.session_environment`.
 *
 * An hour is shorter than some sessions, and one cannot be handed a new environment half-way
 * through. So it is handed ways to ask: a `gh` placed first in its `PATH` and a credential
 * helper, both of which take a fresh token from `helper.ts` once the one it started with is
 * about to lapse. The token itself is in the environment alone: never in an argument, a
 * script nor a setting of git.
 */

import { existsSync, realpathSync } from "node:fs"
import { delimiter, dirname, join } from "node:path"

import type { Environment } from "@ponos/core/agent"
import { privateDir, writeAtomic } from "@ponos/db"

import { entryCommand } from "../entry.ts"
import { quoted, which } from "../shell.ts"
import { type GitHubApps, GitHubAppError } from "./app.ts"
import { gitCredentials } from "./github.ts"

/** The credential helper, and the `gh` a session is given in front of the machine's own. */
function writeTools(state: string, path: string): { helper: string; wrapper: string } {
  const place = join(state, "github")
  const [helper, wrapper] = [join(place, "credential"), join(place, "bin", "gh")]
  privateDir(dirname(wrapper))
  // Replaced rather than rewritten: another session may be reading it now.
  writeAtomic(helper, `#!/bin/sh\nexec ${entryCommand("github/helper")} "$@"\n`, 0o700)
  const real = which("gh", path)
  // Never itself: a runner started from a session would find this one first.
  if (real && dirname(realpathSync(real)) !== realpathSync(dirname(wrapper))) {
    writeAtomic(
      wrapper,
      "#!/bin/sh\n" +
        `fresh=$(${quoted(helper)} token) && [ -n "$fresh" ] && ` +
        "GH_TOKEN=$fresh GITHUB_TOKEN=$fresh && export GH_TOKEN GITHUB_TOKEN\n" +
        `exec ${quoted(real)} "$@"\n`,
      0o700,
    )
  }
  return { helper, wrapper }
}

/**
 * The token, its end, the two ways to replace it once it nears that end, and the bot's name
 * on the commits; {} when no app reaches that owner: the session runs as it always has.
 * `state` is where the two scripts are written.
 */
export async function appEnvironment(
  apps: GitHubApps,
  owner: string,
  { state, environment = process.env }: { state: string; environment?: Environment },
): Promise<Record<string, string>> {
  const found = await apps.installationFor(owner)
  if (!found) return {}
  const path = environment["PATH"] ?? ""
  let given: { token: string; helper: string; wrapper: string }
  try {
    const token = await apps.installationToken(found.app, found.installation.id)
    given = { token, ...writeTools(state, path) }
  } catch (error) {
    // No token, or no room for the two scripts: a session that could not renew is given neither.
    if (error instanceof GitHubAppError || (error instanceof Error && "code" in error)) return {}
    throw error
  }
  const { name, email } = await apps.bot(found.app)
  return {
    GH_TOKEN: given.token,
    GITHUB_TOKEN: given.token,
    PONOS_GITHUB_OWNER: owner,
    PONOS_GITHUB_LAPSES: String(apps.lapses(given.token)),
    GIT_AUTHOR_NAME: name,
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_NAME: name,
    GIT_COMMITTER_EMAIL: email,
    ...gitCredentials(quoted(given.helper), environment),
    ...(existsSync(given.wrapper) && { PATH: [dirname(given.wrapper), path].join(delimiter) }),
  }
}
