/** `ponos clean`: what failures left behind — `commands/cleaning.py`. */

import { existsSync, readdirSync, rmSync, statSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { shortId } from "@ponos/core"
import { ConfigError, RUNNER } from "@ponos/core/agent"
import { discard, isOrphan, isResidue, orphanChanges, shown } from "@ponos/daemon/git/leavings.js"
import { commitsAhead, currentBranch, defaultBranch, GitError, hasRef, isDirty } from "@ponos/daemon/git/repository.js"
import { deleteBranch, removeWorktree, repositoryOf } from "@ponos/daemon/git/worktrees.js"
import { GitHub } from "@ponos/daemon/github/github.js"
import { pullRequestOn } from "@ponos/daemon/github/pull-requests.js"
import {
  type ComposeProject,
  composeProjects,
  end,
  type Process,
  processes,
  stopProject,
  worktreeOf,
  worktrees,
} from "@ponos/daemon/leftovers.js"
import { heldTickets } from "@ponos/daemon/stopping.js"
import { cleanTalks } from "@ponos/daemon/talks.js"
import { going, pruneLogs, Replies } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, dim, ok, say, title, warn } from "../terminal.ts"

const DAYS = 14

/** The eight characters a directory made for a ticket ends with. */
const ticketOf = (directory: string): string => basename(directory).split("-").at(-1) ?? ""

/** What is work in flight here, by those characters. Asked again each time: tickets start meanwhile. */
const inFlight = (here: Here): Set<string> => new Set([...going(here.board(), heldTickets())].map(shortId))

const inside = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder)
        .toSorted()
        .map((name) => join(folder, name))
    : []

/** Remove what failures left behind: worktrees, branches and scratch directories. */
export async function clean(here: Here, given: Values): Promise<number> {
  const force = given.flag("force")
  if (force) await stopStrayWork(here)
  const { state } = here
  // A session's worktree and one a failure left sit side by side: only the board tells them apart.
  const busy = inFlight(here)
  const found = ["worktrees", "scratch"]
    .flatMap((parent) => inside(join(state, parent)))
    .filter((directory) => !busy.has(ticketOf(directory)))
  // Forced or not: residue holds nothing git could lose, so emptying it asks nothing of anybody.
  const directories = await clearResidues(here, found)
  if (directories.length === 0) {
    if (!force) report(await strayWork(here))
    say("Nothing left behind.")
    return 0
  }
  title(`${directories.length} directory(ies) kept`)
  for (const directory of directories) {
    const branch = (await repositoryOf(directory)) && ((await currentBranch(directory)) || "HEAD")
    say(`  ${directory}  ${dim(branch || "no repository")}`)
  }
  if (!force) {
    report(await strayWork(here))
    say(`\n${dim("ponos clean --force to remove them")}`)
    return 0
  }
  const since = inFlight(here)
  await sweep(here, directories.filter((directory) => !since.has(ticketOf(directory))))
  const days = given.number("days") ?? DAYS
  const logs = pruneLogs(state, days)
  if (logs) say(`  removed ${logs} log file(s) older than ${days} days`)
  // Kept while a session still answers on the ticket: the next question lands in the same one.
  const talks = cleanTalks([...new Replies(here.board()).talkedOn()].map(shortId))
  if (talks) say(`  removed ${talks} conversation directory(ies)`)
  return 0
}

// -- the directories -------------------------------------------------------

/** Empty what is only residue, and the orphans holding nothing uncommitted; the others, untouched. */
async function clearResidues(here: Here, directories: readonly string[]): Promise<string[]> {
  const prefix = settings(here)?.runner.branch_prefix ?? RUNNER.branch_prefix
  const left: string[] = []
  let emptied = 0
  for (const directory of directories) {
    const orphan = isOrphan(directory)
    const residue = basename(dirname(directory)) === "worktrees" && isResidue(directory)
    const goes = (orphan || residue) && !(orphan && (await isHeld(here, directory, prefix)))
    if (goes && (await discarded(directory))) emptied += 1
    else left.push(directory)
  }
  if (emptied) say(`  ${emptied} residue(s) and orphaned worktree(s) emptied`)
  return left
}

/** Whether an orphaned worktree holds changes nobody committed — said, with what to do. */
async function isHeld(here: Here, directory: string, prefix: string): Promise<boolean> {
  const changed = await orphanChanges(directory, prefix)
  if (changed.length === 0) return false
  const aside = join(here.state, "orphans")
  warn(`${directory} kept — an orphaned worktree holding changes never committed: ${shown(changed)}`)
  say(`    ${dim(`mkdir -p ${aside} && mv ${directory} ${aside}/   puts it aside`)}`)
  return true
}

async function sweep(here: Here, directories: readonly string[]): Promise<void> {
  const config = settings(here)
  const github = new GitHub({ accounts: config?.github ?? {}, mask: (said) => here.vault().masking.mask(said) })
  for (const directory of directories) {
    if (isOrphan(directory)) {
      // Weighed already: only moving it aside by hand saves the changes it holds.
      warn(`${directory} kept — an orphaned worktree holding changes, see above`)
      continue
    }
    const repository = await repositoryOf(directory)
    if (!repository || !existsSync(repository)) {
      if (existsSync(join(directory, ".git"))) {
        // A clone a session made: git has nothing to say about it.
        rmSync(directory, { recursive: true, force: true })
        isGone(directory, "")
      } else await discarded(directory)
      continue
    }
    const branch = await currentBranch(directory)
    const base = config?.runner.base_branch || (await defaultBranch(repository))
    const held = branch && (await whyKept(github, { base, branch, directory, repository }))
    let aside: string
    try {
      aside = await removeWorktree(repository, directory)
    } catch (error) {
      if (!(error instanceof GitError)) throw error
      warn(error.message)
      continue
    }
    if (!isGone(directory, aside) || !branch) continue
    if (held) {
      warn(`branch ${branch} kept — ${held}`)
      say(`    ${dim(`that ticket cannot run again while it is there: git -C ${repository} branch -D ${branch}`)}`)
      continue
    }
    const refusal = await deleteBranch(repository, branch)
    if (refusal) warn(`branch ${branch} kept — ${refusal}`)
    else say(`  removed branch ${branch}`)
  }
}

/**
 * Why this branch must outlive its worktree; "" when nothing is lost. A branch is named after
 * its ticket: one left behind makes every later attempt refuse, and removing it is the point of
 * `clean` — once it is established that nobody else holds what is on it.
 */
async function whyKept(
  github: GitHub,
  { base, branch, directory, repository }: Record<"base" | "branch" | "directory" | "repository", string>,
): Promise<string> {
  if (await hasRef(repository, `origin/${branch}`)) {
    const url = await pullRequestOn(github, repository, branch)
    if (url) return `it is pushed and its pull request is open — ${url}`
  }
  if (!(await hasRef(repository, `origin/${base}`)) && !(await hasRef(repository, base))) {
    return `there is no ${base} here to compare it against`
  }
  const ahead = await commitsAhead(directory, base)
  if (ahead) return `${ahead} commit(s) of its own are absent from ${base}`
  return (await isDirty(directory)) ? "the worktree has changes that were never committed" : ""
}

/** Whether it is out of the way, once said what became of it — what is true, not what was meant. */
function isGone(directory: string, aside: string): boolean {
  if (aside) {
    say(`  moved ${directory} to ${aside}`)
    say(`    ${dim("not deletable by this user — remove it with sudo when convenient")}`)
    return true
  }
  if (!existsSync(directory)) {
    say(`  removed ${directory}`)
    return true
  }
  const left = statSync(directory).isDirectory() ? inside(directory) : []
  const some = left.slice(0, 5).join(", ") + (left.length > 5 ? ` … ${left.length} in all` : "")
  warn(`${directory} could not be removed — still there: ${some || "the directory itself"}`)
  return false
}

async function discarded(directory: string): Promise<boolean> {
  try {
    return isGone(directory, await discard(directory))
  } catch (error) {
    if (!(error instanceof GitError)) throw error
    warn(error.message)
    return false
  }
}

/** A file that does not parse stops no cleaning: what it says is only a preference here. */
function settings(here: Here) {
  try {
    return here.read()
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return null
  }
}

// -- what still runs in them -------------------------------------------------

interface StrayWork {
  projects: ComposeProject[]
  held: Process[]
}

/** The containers and processes still running from a worktree no ticket in flight holds. */
async function strayWork(here: Here): Promise<StrayWork> {
  const [root, busy] = [worktrees(), inFlight(here)]
  const spared = new Set(inside(root).filter((worktree) => busy.has(ticketOf(worktree))))
  const projects = (await composeProjects(root)).filter(({ directory }) => !spared.has(worktreeOf(directory)))
  return { projects, held: processes(root, spared) }
}

function report({ held, projects }: StrayWork): void {
  for (const { directory, name } of projects) warn(`compose project ${name} still has containers — ${directory}`)
  for (const { command, pid } of held) warn(`process ${pid} still runs in a worktree — ${command.slice(0, 100)}`)
}

async function stopStrayWork(here: Here): Promise<void> {
  const stray = await strayWork(here)
  const { held, projects } = stray
  if (projects.length === 0 && held.length === 0) return
  title(`${projects.length} compose project(s), ${held.length} process(es) left running`)
  report(stray)
  for (const project of projects) {
    if (await stopProject(project)) ok(`compose project ${project.name} brought down`)
    else bad(`compose project ${project.name} could not be brought down`)
  }
  await end(held.map(({ pid }) => pid))
}
