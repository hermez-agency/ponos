/**
 * What a run leaves on disk, and the day it stops being worth keeping — `cleanup.py`.
 *
 * **The board decides, never the disk.** A folder is named after its ticket's short id, and
 * goes once the ticket has been done or cancelled for the retention. In progress, blocked, in
 * review or validated, it stays: a blocked ticket's worktree is where its uncommitted work
 * waits for an answer. A board that cannot be read, or that reads as empty, condemns nothing.
 *
 * **Work that is nowhere else is never removed**, whatever its ticket says: changes nobody
 * committed, commits nothing else would name. A done ticket's branch goes with its worktree
 * only when a remote holds all of it.
 *
 * Whatever its ticket's status, a worktree nobody has touched for `stale_worktree_days` goes
 * too, on stricter terms: every commit pushed. The rest is what no ticket owns: temporary
 * folders, folders no repository knows, what Docker no longer uses.
 */

import { closeSync, existsSync, readFileSync, statSync, utimesSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { shortId, STATUS } from "@ponos/core"
import { cacheDir, installation } from "@ponos/core/agent"
import {
  going,
  isDatabaseFailure,
  listTickets,
  openPrivate,
  privateDir,
  pruneLogs,
  pruneRecords,
  stateDir,
  type TicketRecord,
} from "@ponos/db"

import type { Desk } from "./desk.ts"
import { isFolder, namesIn } from "./files.ts"
import { human, removeFolder, weigh, writtenSince } from "./folders.ts"
import { discard, isOrphan, isResidue, orphanChanges, shown } from "./git/leavings.ts"
import { currentBranch, git, GitError, unpushed } from "./git/repository.ts"
import { deleteBranch, removeWorktree, repositoryOf } from "./git/worktrees.ts"
import { matches } from "./globs.ts"
import { pruneDocker, tmpRoot } from "./leftovers.ts"
import { log } from "./log.ts"
import { keepRotation, logsSize, rotate, type Rotation } from "./rotation.ts"
import { absolute } from "./shell.ts"

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** What the tidy asks of a run, besides what every chapter does. */
export interface CleanupDesk extends Desk {
  /** The tickets whose session this process is following. */
  live: () => Iterable<string>
  /** Drop the sign-ins of the console nobody finished; how many rows. The console's, when there is one. */
  purgeSignIns?: () => number
}

// -- what is held ----------------------------------------------------------------

/** The three places a run fills. */
const PLACES = ["worktrees", "logs", "scratch"] as const
export type Place = (typeof PLACES)[number]

/** Bytes under each of them; `known` are those already measured. */
export async function placeSizes(known: Partial<Record<Place, number>> = {}): Promise<Record<Place, number>> {
  const sizeOf = async (place: Place) => known[place] ?? (await weigh(join(stateDir(), place)))
  return { worktrees: await sizeOf("worktrees"), logs: await sizeOf("logs"), scratch: await sizeOf("scratch") }
}

/** Each worktree's name and bytes, the heaviest first. */
export async function worktreeSizes(): Promise<{ name: string; size: number }[]> {
  const held = []
  for (const path of foldersOf("worktrees")) held.push({ name: basename(path), size: await weigh(path) })
  return held.toSorted((one, other) => other.size - one.size)
}

/** The folders of a place, sorted. A link is not one: what it points at is not ours. */
function foldersOf(place: "worktrees" | "scratch"): string[] {
  return foldersIn(join(stateDir(), place))
}

function foldersIn(root: string, globs: readonly string[] = ["*"]): string[] {
  return namesIn(root)
    .filter((name) => globs.some((glob) => matches(glob, name)))
    .map((name) => join(root, name))
    .filter(isFolder)
}

// -- temporary folders -------------------------------------------------------------

/** A test run or a Chrome in progress writes in its own more often than that. */
const LEGACY_AGE = 2 * HOUR

/** What the sessions and tests of old left straight in `~/.cache` and in the home. */
function legacyTmp(): string[] {
  const cache = dirname(cacheDir(installation()))
  const found = foldersIn(cache, ["tmp*", "ponos-*tmp*", "ponos-tmp*", "pt"])
  // A cache moved elsewhere says nothing about the folder around it.
  return basename(cache) === ".cache" ? [...found, ...foldersIn(dirname(cache), ["tmp*"])] : found
}

/** Bytes under all that `tidyTmp` may take. */
export async function tmpSize(): Promise<number> {
  let total = await weigh(tmpRoot())
  for (const folder of legacyTmp()) total += await weigh(folder)
  return total
}

/**
 * Remove the temporary folders nothing has written in for that long: the sessions' own past
 * `hours`, the older ones past `LEGACY_AGE`. Zero removes none.
 */
export async function tidyTmp(hours: number): Promise<{ count: number; freed: number }> {
  const gone = { count: 0, freed: 0 }
  if (hours <= 0) return gone
  const now = Date.now()
  const targets = [
    ...foldersIn(tmpRoot()).map((path) => ({ path, since: now - hours * HOUR })),
    ...legacyTmp().map((path) => ({ path, since: now - LEGACY_AGE })),
  ]
  for (const { path, since } of targets) {
    if (await writtenSince(path, since)) continue
    gone.freed += await weigh(path)
    gone.count += 1
    await removeFolder(path)
  }
  return gone
}

// -- the logs' ceiling ---------------------------------------------------------------

/** What of a ticket in these columns may still be read against its log. */
const IN_USE: readonly string[] = [STATUS.running, STATUS.blocked, STATUS.review, STATUS.validated]

/**
 * Keep `logs/` under `runner.log_max_mb`. The board is read only when the folder is over it,
 * and one that cannot be read stops the rotation: null.
 */
export async function rotateLogs(desk: CleanupDesk): Promise<Rotation | null> {
  const cap = desk.config.runner.log_max_mb * 1024 * 1024
  const size = await logsSize()
  if (size <= cap) {
    const found = { at: Date.now() / 1000, removed: 0, freed: 0, size, cap, blocked: false }
    keepRotation(found)
    return found
  }
  const tickets = readBoard(desk, "logs not rotated")
  if (!tickets) return null
  const using = tickets.filter((ticket) => IN_USE.includes(ticket.status)).map((ticket) => shortId(ticket.id))
  const found = await rotate(cap, new Set([...inFlight(desk), ...using]))
  keepRotation(found)
  const [left, ceiling] = [human(found.size), human(cap)]
  if (found.removed > 0) {
    const freed = human(found.freed)
    log.info(`logs rotated: ${found.removed} file(s) removed, ${freed} freed, ${left} left (ceiling ${ceiling})`)
  }
  if (found.blocked) {
    log.warning(
      `logs/ holds ${left}, over its ${ceiling} ceiling, and what is left belongs to tickets in` +
        " use: nothing more is removed (runner.log_max_mb)",
    )
  }
  return found
}

function readBoard(desk: CleanupDesk, otherwise: string): TicketRecord[] | null {
  try {
    return listTickets(desk.board)
  } catch (error) {
    if (!isDatabaseFailure(error)) throw error
    desk.say(`  ! ${otherwise}: the board could not be read — ${String(error)}`)
    return null
  }
}

/** The short ids of the tickets being worked on here. */
function inFlight(desk: CleanupDesk): Set<string> {
  return new Set([...going(desk.board, [...desk.live(), ...desk.claimed])].map(shortId))
}

// -- the tidy ------------------------------------------------------------------------

export interface Tidied {
  removed: string[]
  logs: number
  records: number
  /** Bytes. */
  freed: number
  tmp: number
  docker: boolean
}

/** Its date is the last tidy's. */
function stampPath(): string {
  return join(stateDir(), "tidied")
}

/** When the last tidy ran, in milliseconds since the epoch; 0 when none has. */
export function tidiedAt(): number {
  return statSync(stampPath(), { throwIfNoEntry: false })?.mtimeMs ?? 0
}

function stampTidy(): void {
  privateDir(stateDir())
  closeSync(openPrivate(stampPath(), "a"))
  const now = new Date()
  utimesSync(stampPath(), now, now)
}

/** Apply the retention, once a day — or `now`, when the console or a full disk asks. Null when it is not time. */
export async function tidy(desk: CleanupDesk, { now = false } = {}): Promise<Tidied | null> {
  if (!now && Date.now() - tidiedAt() < DAY) return null
  stampTidy()
  const { runner } = desk.config
  const days = runner.log_retention_days
  const records =
    rows(desk, "ponos.db not pruned", () => pruneRecords(desk.board, days)) +
    rows(desk, "MCP keys not purged", () => desk.purgeSignIns?.() ?? 0)
  const logs = pruneLogs(stateDir(), days)
  const tmp = await tidyTmp(runner.tmp_retention_hours)
  const docker = runner.docker_prune && (await pruneDocker())
  const tidied: Tidied = { removed: [], logs, records, freed: tmp.freed, tmp: tmp.count, docker }
  if (!(await tidyFolders(desk, tidied))) return tidied
  const { removed, freed } = tidied
  if (removed.length > 0 || logs || records || tmp.count) {
    desk.say(
      `Tidied: ${removed.length} directory(ies), ${tmp.count} temporary folder(s),` +
        ` ${logs} log file(s), ${records} database row(s), ${Math.floor(freed / 1_000_000)} MB freed.`,
    )
  }
  return tidied
}

function rows(desk: CleanupDesk, otherwise: string, work: () => number): number {
  try {
    return work()
  } catch (error) {
    if (!isDatabaseFailure(error)) throw error
    desk.say(`  ! ${otherwise}: ${String(error)}`)
    return 0
  }
}

/** The worktrees and scratch folders; false when the board was not asked, or not read. */
async function tidyFolders(desk: CleanupDesk, tidied: Tidied): Promise<boolean> {
  const { log_retention_days: days, stale_worktree_days: stale, clean_done_worktrees } = desk.config.runner
  const doneToo = days > 0 && clean_done_worktrees
  if (!doneToo && stale <= 0) return false
  const tickets = readBoard(desk, "not tidied")
  if (!tickets) return false
  // An empty board is one that was not read, not one whose every ticket was deleted.
  if (tickets.length === 0) return true
  const verdict = judge(tickets, { retention: (days > 0 ? days : stale) * DAY, stale: stale * DAY, doneToo })
  for (const place of ["worktrees", "scratch"] as const) {
    for (const folder of foldersOf(place)) {
      // Asked again each time: a ticket may have been taken while the last one was removed.
      const found = inFlight(desk).has(ownerOf(folder)) ? "kept" : verdict(place, folder)
      if (found === "kept") continue
      const size = await weigh(folder)
      const gone =
        place === "scratch"
          ? await removeFolder(folder)
          : await dropWorktree(desk, folder, { forgotten: found === "forgotten" })
      if (!gone) continue
      tidied.removed.push(folder)
      tidied.freed += size
    }
  }
  return true
}

/** The short id a folder was named after: `<project>-<short>`, `rebase-<short>`. */
function ownerOf(folder: string): string {
  return basename(folder).slice(basename(folder).lastIndexOf("-") + 1)
}

interface Terms {
  /** Milliseconds, like `stale`. */
  retention: number
  /** Zero forgets no worktree. */
  stale: number
  /** Whether a closed ticket's folder goes. */
  doneToo: boolean
}

/**
 * What the board says of a folder: `condemned` by its ticket being closed, or gone from a
 * board nobody can ask it back from; `forgotten`, a worktree only its age is against.
 */
function judge(tickets: readonly TicketRecord[], { retention, stale, doneToo }: Terms) {
  const now = Date.now()
  const byShort = Map.groupBy(tickets, (ticket) => shortId(ticket.id))
  const isClosed = ({ status, edited_at }: TicketRecord) =>
    (status === STATUS.done || status === STATUS.cancelled) && (Date.parse(edited_at) || now) < now - retention
  return (place: "worktrees" | "scratch", folder: string): "condemned" | "forgotten" | "kept" => {
    const owners = byShort.get(ownerOf(folder)) ?? []
    const written = statSync(folder, { throwIfNoEntry: false })?.mtimeMs ?? now
    // Of no ticket: a worktree may still hold commits, and is only judged by its age.
    const orphan = owners.length === 0 && (place === "scratch" || isResidue(folder))
    const closed = doneToo && owners.length > 0 && owners.every(isClosed)
    if (written < now - retention && (closed || orphan)) return "condemned"
    const running = owners.some(({ status }) => status === STATUS.running)
    if (place === "worktrees" && stale > 0 && !running && touched(folder) < now - stale) return "forgotten"
    return "kept"
  }
}

/**
 * When anything in a worktree last moved, its top level and git's own files being asked: a
 * folder's date says nothing of the files edited further down.
 */
function touched(folder: string): number {
  const moments = [folder, ...gitFiles(folder)].flatMap((path) => {
    const found = statSync(path, { throwIfNoEntry: false })
    return found ? [found.mtimeMs] : []
  })
  return moments.length > 0 ? Math.max(...moments) : Date.now()
}

function gitFiles(folder: string): string[] {
  try {
    const pointer = readFileSync(join(folder, ".git"), "utf8")
    if (!pointer.startsWith("gitdir:")) return []
    const registration = absolute(pointer.slice("gitdir:".length).trim(), folder)
    return [join(registration, "index"), join(registration, "HEAD")]
  } catch {
    return []
  }
}

/**
 * Remove what these tickets, by their short ids, left in the state: their project was
 * deleted. The repository is not in the state and is never touched. The caller has checked
 * that no session runs.
 */
export async function dropFor(desk: Desk, shorts: ReadonlySet<string>): Promise<{ removed: string[]; kept: string[] }> {
  const [removed, kept]: [string[], string[]] = [[], []]
  for (const place of ["worktrees", "scratch"] as const) {
    for (const folder of foldersOf(place).filter((one) => shorts.has(ownerOf(one)))) {
      const gone = place === "scratch" ? await removeFolder(folder) : await dropWorktree(desk, folder)
      ;(gone ? removed : kept).push(folder)
    }
  }
  return { removed, kept }
}

// -- one worktree ----------------------------------------------------------------------

/** Remove a worktree, unless it holds work that is nowhere else; whether it went. */
async function dropWorktree(desk: Desk, folder: string, { forgotten = false } = {}): Promise<boolean> {
  try {
    const repository = await repositoryOf(folder)
    if (repository) return await dropKnown(desk, { repository, folder, forgotten })
    if (isOrphan(folder)) return await dropOrphan(desk, folder)
    // A clone, or a folder only its age condemns: not ours to guess about.
    if (forgotten || !isResidue(folder)) return false
    await discard(folder)
    return true
  } catch (error) {
    if (!(error instanceof GitError)) throw error
    desk.say(`  ! ${basename(folder)} kept: ${error.message}`)
    return false
  }
}

async function dropKnown(
  desk: Desk,
  { repository, folder, forgotten }: { repository: string; folder: string; forgotten: boolean },
): Promise<boolean> {
  const keep = (why: string) => {
    desk.say(`  ! ${basename(folder)} kept: ${why}`)
    return false
  }
  // Not `isDirty`, which reads a git that fails as nothing to lose.
  const status = await git(["status", "--porcelain"], folder)
  if (!status.ok) return keep(`git cannot say whether it has uncommitted changes — ${status.err || status.out}`)
  if (status.out) return keep("it has uncommitted changes")
  const pushed = (await unpushed(folder)) === 0
  const branch = await currentBranch(folder)
  // On a branch, a done ticket's commits outlive the worktree: the branch stays. On none, nothing names them.
  if (!pushed && (forgotten || !branch)) return keep("it holds commits no remote has")
  await removeWorktree(repository, folder)
  if (existsSync(folder)) return keep("it could not be removed")
  if (branch && pushed) await deleteBranch(repository, branch)
  return true
}

/**
 * A worktree whose registration is gone: no git command works in it, so its files are
 * compared with its ticket's branch instead.
 */
async function dropOrphan(desk: Desk, folder: string): Promise<boolean> {
  const name = basename(folder)
  const { branch_prefix: prefix, base_branch: base } = desk.config.runner
  const changed = await orphanChanges(folder, prefix, base)
  if (changed.length > 0) {
    const aside = join(stateDir(), "orphans")
    desk.say(
      `  ! ${name} kept: an orphaned worktree holding changes never committed (${shown(changed)})` +
        ` — mkdir -p ${aside} && mv ${folder} ${aside}/`,
    )
    return false
  }
  const moved = await discard(folder)
  if (!moved && existsSync(folder)) {
    desk.say(`  ! ${name} kept: an orphaned worktree that could not be removed`)
    return false
  }
  desk.say(`  ${name}: orphaned worktree ${moved ? `moved aside to ${moved}` : "removed"}`)
  return true
}
