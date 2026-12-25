/** What the checks of `health/` read, on a machine of the case's own and against no real service. */

import { join } from "node:path"

import { type HealthCheck, installation } from "@ponos/core/agent"
import { BrowserHolds, Library } from "@ponos/db"

import { filled, type HealthDesk } from "../src/health/index.ts"
import { Resolver } from "../src/projects.ts"
import { gitHubApi, reaching } from "./github-api.ts"
import { providersOf, running } from "./run-support.ts"
import { github, type Machine, machine } from "./support.ts"

export interface Installed extends Partial<HealthDesk> {
  on?: Machine
  text?: string
  secrets?: Record<string, string>
}

/** GitHub with nothing on it. */
const nobody = () => gitHubApi(() => [404, { message: "Not Found" }])

export function installationOf({ on = machine(), text = "", secrets, ...given }: Installed = {}): HealthDesk & { on: Machine } {
  const run = running(on, { text, ...(secrets && { secrets }) })
  const { access, apps, vault } = reaching(on, { http: given.http ?? nobody().http })
  const hub = github({ accounts: run.config.github, grants: access })
  const { board, config, ledger, settings } = run
  return {
    ...run,
    on,
    access,
    apps,
    vault,
    github: hub,
    http: nobody().http,
    state: on.state,
    machine: installation(),
    container: false,
    holds: new BrowserHolds(board, on.state),
    library: new Library(board, on.state),
    providers: providersOf(),
    claimed: new Set<string>(),
    live: () => [],
    resolver: new Resolver({ root: config.runner.workspace_root, github: hub, settings, board: ledger }),
    ...given,
  }
}

export const verdicts = (checks: readonly HealthCheck[]) => checks.map(({ code, state }) => `${code} ${state}`)

/** Every check as `doctor` reads it, its evidence too. */
export const linesOf = (checks: readonly HealthCheck[]) =>
  checks
    .map((one) => `${one.state} ${one.code} ${filled(one, one.title)}: ${filled(one, one.said)} ${one.evidence}`)
    .join("\n")

export const worktree = ({ state }: Machine, name: string) => join(state, "worktrees", name)
