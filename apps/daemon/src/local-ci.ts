/**
 * The project's CI, run on this machine before the pull request is opened — `local_ci.py`.
 *
 * A red CI goes straight back to the session that wrote the code, instead of costing a
 * second one an hour later. GitHub's still runs, and is still the one a merge waits for.
 *
 * **Only where Docker answers**: judged against whatever is installed here, a CI would be
 * red or green where GitHub's is not. **Named after the ticket, and gone when it ends**: two
 * tickets running the same `docker compose up` would fight over the same containers.
 */

import { closeSync, existsSync } from "node:fs"
import { delimiter, extname, join } from "node:path"

import { shortId, trim } from "@ponos/core"
import { flock, openPrivate, privateDir, stateDir } from "@ponos/db"

import { type Plan, type Ran, runCommand } from "./command.ts"
import { namesIn } from "./files.ts"
import { log } from "./log.ts"
import { NOT_FOUND, run, seconds, spoken, TIMED_OUT, which } from "./shell.ts"

/** The label `act` is asked to put on its containers. */
export const LABEL = "ponos.ci"
const PREFIX = "ponos-ci-"

const TAIL = { lines: 200, characters: 20_000 }

// -- docker --------------------------------------------------------------------

export interface Docker {
  installed: boolean
  /** Whether its daemon answers. */
  running: boolean
  version: string
  error: string
}

/** The settings page is opened often, and a daemon just started should not wait for a restart. */
const CACHE_MS = 60_000

let asked: { at: number; found: Promise<Docker> } | null = null

/** Whether Docker is here and answers, asked once a minute. */
export function docker({ fresh = false } = {}): Promise<Docker> {
  if (fresh || !asked || performance.now() - asked.at >= CACHE_MS) asked = { at: performance.now(), found: probe() }
  return asked.found
}

async function probe(): Promise<Docker> {
  if (!which("docker")) return { installed: false, running: false, version: "", error: "" }
  const answered = await run(["docker", "info", "--format", "{{.ServerVersion}}"], { timeout: 10 })
  if (answered.ok && answered.out) return { installed: true, running: true, version: answered.out, error: "" }
  const error = spoken(answered.err || answered.out).at(-1) ?? `exit ${answered.code}`
  return { installed: true, running: false, version: "", error }
}

// -- what runs -------------------------------------------------------------------

/** What the containers and networks of a ticket's CI are called. */
export function ciName(ticket: string): string {
  return PREFIX + shortId(ticket)
}

export type CiPlan = Plan<"project" | "act">

/** The command the project declared, else its workflows through `act`, else null. */
export function planCi(declared: string, workdir: string, ticket: string): CiPlan | null {
  const command = trim(declared)
  if (command) return { argv: ["sh", "-c", command], shown: command, source: "project" }
  const act = which("act")
  if (!act || !hasWorkflows(workdir)) return null
  // `--rm` removes the containers with their job; the label finds those of a killed run.
  const label = `--label ${LABEL}=${ciName(ticket)}`
  return { argv: [act, "--rm", "--container-options", label], shown: "act", source: "act" }
}

function hasWorkflows(workdir: string): boolean {
  return namesIn(join(workdir, ".github", "workflows")).some((name) => [".yml", ".yaml"].includes(extname(name)))
}

/**
 * The runner's environment, the project's keys and the ticket's names — less the runner's own
 * code: a `PYTHONPATH` that provides `ponos` had a branch tested on the installed version.
 */
export function ciEnvironment(name: string, secrets: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
  const { PYTHONPATH = "", ...own } = process.env
  const kept = PYTHONPATH.split(delimiter).filter((entry) => entry && !existsSync(join(entry, "ponos", "__init__.py")))
  return {
    ...own,
    ...(kept.length > 0 ? { PYTHONPATH: kept.join(delimiter) } : {}),
    ...secrets,
    // Nobody is watching: no watch mode, no prompt.
    CI: "true",
    COMPOSE_PROJECT_NAME: name,
    PONOS_CI_NAME: name,
  }
}

export function runCi(
  plan: CiPlan,
  { name, secrets, workdir, ...limits }: {
    workdir: string
    /** `ciName` of its ticket. */
    name: string
    log: string
    minutes: number
    secrets?: Readonly<Record<string, string>>
  },
): Promise<Ran> {
  const environment = ciEnvironment(name, secrets)
  return runCommand(plan, { ...limits, cwd: workdir, environment, called: "local CI", tail: TAIL })
}

// -- what it leaves --------------------------------------------------------------

async function dockerLines(...args: string[]): Promise<string[]> {
  if (!which("docker")) return []
  const answered = await run(["docker", ...args], { timeout: 60 })
  if (answered.code === TIMED_OUT || answered.code === NOT_FOUND) {
    log.warning(`docker ${args.join(" ")}: ${answered.err}`)
    return []
  }
  return spoken(answered.out)
}

/** Remove what `list` finds by any of those filters; how many went. */
async function sweep(filters: string[], list: string[], remove: string[]): Promise<number> {
  const found = new Set<string>()
  for (const filter of filters) {
    for (const id of await dockerLines(...list, "--filter", filter)) found.add(id)
  }
  return found.size > 0 ? (await dockerLines(...remove, ...[...found].toSorted())).length : 0
}

/**
 * Remove every container, network and compose volume of one ticket's CI; how many went.
 * Found by the label `act` was given, by the compose project and by name: a command may
 * start them any of the three ways.
 */
export async function cleanCi(name: string): Promise<number> {
  const compose = `label=com.docker.compose.project=${name}`
  const labels = [`label=${LABEL}=${name}`, compose]
  const containers = await sweep([...labels, `name=^/?${name}`], ["ps", "-aq"], ["rm", "-f", "-v"])
  const networks = await sweep([...labels, `name=^${name}`], ["network", "ls", "-q"], ["network", "rm"])
  return containers + networks + (await sweep([compose], ["volume", "ls", "-q"], ["volume", "rm", "-f"]))
}

// -- a few at a time -------------------------------------------------------------

/**
 * `work`, in one of this machine's `places` for a local CI: each is a set of containers.
 *
 * A place is a `flock` on a file, the one the Python takes: the console and both daemons
 * count the same. Held by the open file, so two runs of this process count as two.
 * `waiting` is called once, the first time none is free.
 */
export async function inCiPlace<T>(
  places: number,
  work: (place: number) => Promise<T>,
  { waiting, every = 5 }: { waiting?: () => void; /** In seconds. */ every?: number } = {},
): Promise<T> {
  const folder = privateDir(join(stateDir(), "local-ci"))
  let taken = take(folder, places)
  if (!taken) waiting?.()
  while (!taken) {
    await seconds(every)
    taken = take(folder, places)
  }
  try {
    return await work(taken.place)
  } finally {
    closeSync(taken.descriptor)
  }
}

function take(folder: string, places: number): { place: number; descriptor: number } | null {
  for (let place = 0; place < Math.max(1, places); place += 1) {
    const descriptor = openPrivate(join(folder, `place-${place}.lock`), "a")
    let ours = false
    try {
      ours = flock(descriptor, { wait: false })
    } finally {
      if (!ours) closeSync(descriptor)
    }
    if (ours) return { place, descriptor }
  }
  return null
}
