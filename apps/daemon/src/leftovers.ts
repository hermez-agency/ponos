/**
 * What a session starts and does not stop: its processes and its containers —
 * `leftovers.py`.
 *
 * Claude Code runs each command in a session of its own, so a `pnpm dev &` is in no group of
 * ours: what ties it to the ticket is its working directory, under the worktree. A container
 * belongs to Docker's daemon, and its link is the label Compose puts on it.
 *
 * **Volumes are the delicate part.** A Compose project named after the worktree is this
 * ticket's alone, and `down -v` loses nothing; one under the repository's shared name may be
 * the developer's own database, and its volumes are never removed. Hence the
 * `COMPOSE_PROJECT_NAME` a session is given.
 *
 * Nothing here throws: tidying up must not turn a finished ticket into a failed one.
 */

import { mkdirSync, readdirSync, readFileSync, readlinkSync } from "node:fs"
import { basename, dirname, join, resolve, sep } from "node:path"

import { cacheDir, installation } from "@ponos/core/agent"
import { stateDir } from "@ponos/db"

import { namesIn } from "./files.ts"
import { removeFolder } from "./folders.ts"
import { matches } from "./globs.ts"
import { log } from "./log.ts"
import { run, seconds, which } from "./shell.ts"

const PROJECT_LABEL = "com.docker.compose.project"
const DIRECTORY_LABEL = "com.docker.compose.project.working_dir"
/** In seconds. */
const DOWN_TIMEOUT = 180

// -- whose it is -----------------------------------------------------------------

export function worktrees(): string {
  return join(stateDir(), "worktrees")
}

function isUnder(path: string, root: string): boolean {
  const asked = resolve(path)
  return asked === root || asked.startsWith(root + sep)
}

/** The ticket's worktree that path is, or is in; "" when it is under none. */
export function worktreeOf(path: string): string {
  const [root, asked] = [worktrees(), resolve(path)]
  if (asked === root || !isUnder(asked, root)) return ""
  return join(root, asked.slice(root.length + 1).split(sep, 1)[0] ?? "")
}

/**
 * The Compose project of a worktree's session: its directory's name, `<project>-<short id>`,
 * in the letters Compose takes.
 */
export function composeName(worktree: string): string {
  const name = basename(worktree)
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]/g, "-")
    .replace(/^[-_]+/, "")
  return name || "ticket"
}

/** What a session there is told, so that its containers are its own. */
export function composeEnvironment(workdir: string): Record<string, string> {
  const worktree = worktreeOf(workdir)
  return worktree ? { COMPOSE_PROJECT_NAME: composeName(worktree) } : {}
}

// -- temporary folders -------------------------------------------------------------

/** Where every session's TMPDIR is: one place Ponos knows, and can empty. */
export function tmpRoot(): string {
  return join(cacheDir(installation()), "tmp")
}

/** A TMPDIR of its own for a session, "" when it cannot be made. */
export function makeTmp(session: string): string {
  const folder = join(tmpRoot(), session.replaceAll(/[^A-Za-z0-9_-]/g, "-") || "session")
  try {
    mkdirSync(folder, { recursive: true })
    return folder
  } catch {
    return ""
  }
}

/** Remove a session's TMPDIR: only ever one `makeTmp` made. */
export async function dropTmp(folder: string): Promise<void> {
  if (folder && dirname(resolve(folder)) === tmpRoot()) await removeFolder(resolve(folder))
}

// -- docker --------------------------------------------------------------------------

/** Docker's output, or null when it is absent, down or refused. */
async function docker(args: readonly string[], timeout: number): Promise<string | null> {
  if (!which("docker")) return null
  const answered = await run(["docker", ...args], { timeout })
  return answered.ok ? answered.out : null
}

/**
 * What no container, running or stopped, refers to any more. Images and build cache of more
 * than a day only: one pulled a minute ago is for a ticket about to start. False when Docker
 * is absent or refused it all.
 */
export async function pruneDocker(): Promise<boolean> {
  let done = false
  for (const command of [
    ["image", "prune", "-a", "-f", "--filter", "until=24h"],
    ["builder", "prune", "-f", "--filter", "until=24h"],
    ["volume", "prune", "-f"],
  ]) {
    if ((await docker(command, DOWN_TIMEOUT)) !== null) done = true
  }
  return done
}

/** What Docker says it could give back, as `Images 23GB, Build Cache 15GB`; or "". */
export async function dockerReclaimable(): Promise<string> {
  const said = await docker(["system", "df", "--format", "{{.Type}}\t{{.Reclaimable}}"], 30)
  return (said ?? "")
    .split("\n")
    .flatMap((line) => {
      const [type = "", reclaimable = ""] = line.split("\t")
      return type && reclaimable && !reclaimable.startsWith("0B") ? [`${type} ${reclaimable.split(" ", 1)[0]}`] : []
    })
    .join(", ")
}

/** A Compose project that has containers started from that directory. */
export interface ComposeProject {
  name: string
  directory: string
}

export async function composeProjects(under: string): Promise<ComposeProject[]> {
  const format = `{{.Label "${PROJECT_LABEL}"}}\t{{.Label "${DIRECTORY_LABEL}"}}`
  const said = await docker(["ps", "-a", "--filter", `label=${DIRECTORY_LABEL}`, "--format", format], 30)
  const found = new Map<string, ComposeProject>()
  for (const line of (said ?? "").split("\n")) {
    const [name = "", directory = ""] = line.split("\t")
    if (name && directory && isUnder(directory, under) && !found.has(name)) found.set(name, { name, directory })
  }
  return [...found.values()]
}

/** `docker compose down`, with the volumes only when they are the worktree's own. */
export async function stopProject({ name, directory }: ComposeProject): Promise<boolean> {
  const worktree = worktreeOf(directory)
  const own = worktree !== "" && name === composeName(worktree)
  const down = ["compose", "-p", name, "down", "--remove-orphans", ...(own ? ["-v"] : [])]
  const stopped = (await docker(down, DOWN_TIMEOUT)) !== null
  if (!stopped) log.warning(`leftovers: compose project ${name} could not be brought down`)
  return stopped
}

/** Bring down the containers started from that worktree; those of anywhere else are not ours. */
export async function sweep(workdir: string): Promise<ComposeProject[]> {
  if (!worktreeOf(workdir)) return []
  const stopped: ComposeProject[] = []
  for (const project of await composeProjects(workdir)) {
    if (!(await stopProject(project))) continue
    stopped.push(project)
    log.info(`leftovers: brought down compose project ${project.name}`)
  }
  return stopped
}

// -- processes -----------------------------------------------------------------------

export interface Process {
  pid: number
  command: string
}

/** Every process but this one whose working directory is there, those of `spared` worktrees left out. */
export function processes(under: string, spared: ReadonlySet<string> = new Set()): Process[] {
  return pids().flatMap((pid) => {
    try {
      const cwd = readlinkSync(`/proc/${pid}/cwd`)
      if (!isUnder(cwd, under) || spared.has(worktreeOf(cwd))) return []
      const command = readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ").trim()
      return [{ pid, command: command || String(pid) }]
    } catch {
      return [] // gone, or not ours to look at
    }
  })
}

function pids(): number[] {
  try {
    const names = readdirSync("/proc").filter((name) => /^\d+$/.test(name))
    return names.map(Number).filter((pid) => pid !== process.pid)
  } catch {
    return []
  }
}

/**
 * End every process still running in the worktree of `workdir`, its session over: the whole
 * worktree, a command run from `frontend/` being the ticket's as much as one from its root.
 */
export async function stopProcesses(workdir: string): Promise<number[]> {
  const worktree = worktreeOf(workdir)
  if (!worktree) return []
  const found = processes(worktree).map(({ pid }) => pid)
  if (found.length > 0) {
    await end(found)
    log.info(`leftovers: stopped ${found.length} process(es) left running in ${worktree}`)
  }
  return found
}

/** End processes found by `processes`: asked, given two seconds, then made to. */
export async function end(found: readonly number[]): Promise<void> {
  let left = found.filter((pid) => signal(pid, "SIGTERM"))
  for (let waited = 0; waited < 2 && left.length > 0; waited += 0.05) {
    await seconds(0.05)
    left = left.filter((pid) => signal(pid, 0))
  }
  for (const pid of left) signal(pid, "SIGKILL")
}

/** Whether it was there to be told. */
function signal(pid: number, sign: NodeJS.Signals | 0): boolean {
  try {
    return process.kill(pid, sign)
  } catch {
    return false
  }
}

// -- compose files that defeat it ------------------------------------------------------

/** The compose files there that fix a `container_name`, which two projects cannot both own. */
export function pinned(workdir: string): string[] {
  const names = namesIn(workdir)
  return ["docker-compose*.y*ml", "compose*.y*ml"]
    .flatMap((glob) => names.filter((name) => matches(glob, name)))
    .filter((name) => {
      try {
        return /^\s*container_name\s*:/m.test(readFileSync(join(workdir, name), "utf8"))
      } catch {
        return false
      }
    })
}

/** Reported, never edited: the repository is not ours. */
export function warnPinned(workdir: string): void {
  if (!worktreeOf(workdir)) return
  for (const name of pinned(workdir)) {
    log.warning(
      `leftovers: ${name} pins container_name, so two tickets of this repository cannot ` +
        "each run their own containers (COMPOSE_PROJECT_NAME does not rename them)",
    )
  }
}
