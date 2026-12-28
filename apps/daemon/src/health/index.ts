/**
 * Whether the installation can run a ticket, and what to do when it cannot — `health/`.
 *
 * A badly configured Ponos fails without a word: the ticket does not start, or dies on a
 * repository nobody can push to. This is the one place that asks, for two readers — `ponos
 * doctor` and the dashboard of the console — so that they cannot disagree about "in place".
 *
 * - **A check is data, and its sentences are templates**, which the terminal fills in and the
 *   console translates. What a tool printed travels in `evidence`, quoted as it came.
 * - **A fix is offered only when Ponos can make it, and never made unasked.** Everything else
 *   happens in somebody else's interface: the check says the exact steps, and the link.
 * - **Nothing here fails the caller.** A check that cannot be made says so as a check.
 */

import { problemsIn } from "@ponos/core/agent"

import { log } from "../log.ts"
import { version } from "../version.ts"
import { boardChecks, declaredProjects } from "./board.ts"
import { check, firstLineOf, type Group, GROUPS, type HealthCheck, type HealthDesk, reason } from "./check.ts"
import { claudeChecks, modelChecks, openrouterChecks } from "./claude.ts"
import { billingChecks, githubAccess, tokenChecks } from "./github.ts"
import { databaseChecks, notificationChecks, strayChecks, versionChecks } from "./installation.ts"
import { machineChecks } from "./machine.ts"
import { projectChecks, workspaceChecks } from "./projects.ts"
import { settingsChecks } from "./settings.ts"

export { filled, type HealthCheck, type HealthDesk } from "./check.ts"
export { makeFix, tightenState } from "./fixing.ts"
export { unopened } from "./installation.ts"
export { problemsIn }

async function guarded(group: Group, ask: () => HealthCheck[] | Promise<HealthCheck[]>): Promise<HealthCheck[]> {
  try {
    return await ask()
  } catch (error) {
    log.error(`health: the ${group} checks could not be made — ${error instanceof Error ? error.stack : String(error)}`)
    const evidence = firstLineOf(reason(error))
    return [{ ...check(`${group}.unknown`, "warn", "Check", "This check could not be made.", { evidence }) }]
  }
}

/** Every check, in the order the dashboard lists them. `running` is the version that does. */
export async function runHealth(desk: HealthDesk, running: string): Promise<HealthCheck[]> {
  const projects = declaredProjects(desk.ledger)
  const board = await guarded("board", () => boardChecks(desk))
  const [perProject, others] = await Promise.all([
    Promise.all(projects.map((project) => guarded("projects", () => projectChecks(desk, project)))),
    Promise.all([
      guarded("github", () => githubAccess(desk, projects.length > 0)),
      guarded("claude", () => claudeChecks(desk)),
      guarded("claude", () => openrouterChecks(desk)),
      guarded("claude", () => modelChecks(desk.config)),
      guarded("github", () => tokenChecks(desk)),
      guarded("github", () => billingChecks(desk)),
      guarded("projects", () => workspaceChecks(desk)),
      guarded("machine", () => machineChecks(desk)),
      guarded("machine", () => notificationChecks(desk)),
      guarded("machine", () => versionChecks(desk, running)),
      guarded("machine", () => databaseChecks(desk.board)),
      guarded("machine", () => strayChecks(desk)),
      guarded("settings", () => settingsChecks(desk)),
    ]),
  ])
  return inOrder([...board, ...perProject.flat(), ...others.flat()])
}

/** What the console is handed: the checks, and when they were made. */
export async function healthReport(desk: HealthDesk) {
  const checks = await runHealth(desk, version())
  return { checks, problems: problemsIn(checks), checked_at: new Date().toISOString() }
}

/**
 * By group, each check keeping its place within its own. A repository the board's projects
 * already answered for is said once, there.
 */
export function inOrder(checks: readonly HealthCheck[]): HealthCheck[] {
  const covered = new Set(
    checks.filter(({ code }) => code === "github.repository").map(({ params }) => params["repository"]),
  )
  const kept = checks.filter(({ code, params }) => code !== "github.reach" || !covered.has(params["repository"]))
  return GROUPS.flatMap((group) => kept.filter((one) => one.group === group))
}
