/** What a session finds in its environment: the runner's, less what is the runner's own. */

import { SECRETS, VAULT_KEY_VARIABLE } from "@ponos/core/agent"

export type Environment = Readonly<Record<string, string | undefined>>

/**
 * In a container every secret of the runner is a variable, and a session handed them all could
 * `env` them into its transcript. What `[vault]` grants its project and what its provider
 * needs is given by the caller.
 */
export function inheritable(environment: Environment = process.env): Record<string, string> {
  const withheld = new Set<string>([...Object.values(SECRETS), VAULT_KEY_VARIABLE])
  return Object.fromEntries(
    Object.entries(environment).flatMap(([name, value]) =>
      value === undefined || withheld.has(name) ? [] : [[name, value]],
    ),
  )
}

/**
 * What the usual test runners and builds read for how many workers to start. Playwright and
 * Jest read nothing: theirs are for a configuration that asks. `MAKEFLAGS` is left out:
 * `make` runs one job when nobody says otherwise, and `-j` would raise that.
 */
export const WORKERS = [
  "VITEST_MAX_WORKERS",
  "VITEST_MAX_THREADS",
  "VITEST_MAX_FORKS",
  "PLAYWRIGHT_WORKERS",
  "JEST_WORKERS",
  "PYTEST_XDIST_AUTO_NUM_WORKERS",
  "CARGO_BUILD_JOBS",
  "GOMAXPROCS",
] as const

/** Hold a session's tests to `count` workers. */
export function workersEnvironment(count: number): Record<string, string> {
  return Object.fromEntries(WORKERS.map((name) => [name, String(Math.max(1, count))]))
}
