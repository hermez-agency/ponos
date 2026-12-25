/** The daily tidy, on real throwaway repositories: what goes, and above all what does not. */

import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"

import { type Config, RUNNER } from "@ponos/core/agent"
import { claim, createTicket, OAuth, trackSession } from "@ponos/db"
import { beforeEach, expect, onTestFinished, test, vi } from "vitest"

import {
  type CleanupDesk,
  dropFor,
  placeSizes,
  rotateLogs,
  tidiedAt,
  tidy,
  tmpSize,
  worktreeSizes,
} from "../src/cleanup.ts"
import type { Desk } from "../src/desk.ts"
import { human } from "../src/folders.ts"
import { tmpRoot } from "../src/leftovers.ts"
import { lastRotation } from "../src/rotation.ts"
import { commit, desk, fake, machine, type Machine, repository, sh, type Told, write } from "./support.ts"

const DAY = 86_400
/** Of the ticket a case is about. */
const SHORT = "1a2b3c4d"

let on: Machine
let clone: string
let run: CleanupDesk & Told

beforeEach(() => {
  on = machine()
  clone = repository(on).clone
  const made: Desk & Told = desk(on)
  run = { ...made, live: () => [] }
})

function runner(values: Partial<Config["runner"]>): void {
  run = { ...run, config: { ...run.config, runner: { ...run.config.runner, ...values } } }
}

function ticket(status: string, days: number, short = SHORT): string {
  const edited_at = new Date(Date.now() - days * DAY * 1000).toISOString()
  return createTicket(run.board, short, { id: short.padStart(32, "0"), status, edited_at }).id
}

function age(days: number, ...paths: string[]): void {
  const moment = Date.now() / 1000 - days * DAY
  for (const path of paths) utimesSync(path, moment, moment)
}

/** A folder with a file in it, both that old. */
function aged(path: string, days: number): string {
  write(path, { "work.txt": "x".repeat(1000) })
  age(days, join(path, "work.txt"), path)
  return path
}

const inState = (...names: string[]) => join(on.state, ...names)

/** A ticket's worktree on its own branch, nothing in it touched for that long. */
function worktree(days: number, short = SHORT, work: (path: string) => void = () => {}): string {
  const path = inState("worktrees", `app-${short}`)
  sh(clone, "worktree", "add", "-q", "-b", `ticket/x-${short}`, path, "main")
  work(path)
  forget(days, path)
  return path
}

function forget(days: number, path: string): void {
  const registration = sh(path, "rev-parse", "--absolute-git-dir")
  age(days, join(registration, "index"), join(registration, "HEAD"), path)
}

/** What `git worktree remove --force` leaves when it stops half-way. */
function orphaned(path: string, days = 30): string {
  rmSync(join(clone, ".git", "worktrees"), { recursive: true })
  age(days, path)
  return path
}

const branches = () => sh(clone, "branch", "--format=%(refname:short)").split("\n")

// -- what goes ---------------------------------------------------------------

test.each(["done", "cancelled"])("a ticket %s for long loses its worktree, branch and scratch", async (status) => {
  ticket(status, 30)
  const [path, scratch] = [worktree(30), aged(inState("scratch", `deliver-${SHORT}`), 30)]
  const tidied = await tidy(run)
  expect(tidied?.removed).toEqual([path, scratch])
  expect(existsSync(path) || existsSync(scratch)).toBe(false)
  expect(tidied?.freed).toBeGreaterThanOrEqual(1000)
  expect(branches()).toEqual(["main"])
  expect(sh(clone, "worktree", "list").split("\n")).toHaveLength(1)
  expect(run.said.at(-1)).toMatch(/^Tidied: 2 directory\(ies\), 0 temporary folder\(s\)/)
})

test("a tidy runs once a day, and whenever it is asked for", async () => {
  expect(tidiedAt()).toBe(0)
  expect(await tidy(run)).not.toBeNull()
  expect(Date.now() - tidiedAt()).toBeLessThan(10_000)
  expect(await tidy(run)).toBeNull()
  expect(await tidy(run, { now: true })).not.toBeNull()
  age(2, inState("tidied"))
  expect(await tidy(run)).not.toBeNull()
})

test("what no ticket on the board owns goes once it is old enough", async () => {
  ticket("ready", 1, "00000001")
  const gone = [aged(inState("worktrees", ".vite"), 30), aged(inState("scratch", `notes-${SHORT}`), 30)]
  const young = [aged(inState("worktrees", "copy-0000000a"), 1), aged(inState("scratch", "kind-0000000b"), 1)]
  expect((await tidy(run))?.removed).toEqual(gone)
  expect(young.every((path) => existsSync(path))).toBe(true)
})

test("a forgotten worktree goes, whatever its ticket's status or without one", async () => {
  ticket("blocked", 40)
  const [blocked, nobody] = [worktree(40), worktree(40, "00000002")]
  expect((await tidy(run))?.removed).toEqual([nobody, blocked])
  expect(branches()).toEqual(["main"])
})

test("a done ticket's commits nobody pushed stay on their branch", async () => {
  ticket("done", 30)
  const path = worktree(30, SHORT, (at) => commit(at, { "a.txt": "a" }))
  expect((await tidy(run))?.removed).toEqual([path])
  expect(branches()).toEqual(["main", `ticket/x-${SHORT}`])
})

// -- what the board keeps ----------------------------------------------------

test.each(["blocked", "review", "validated", "progress", "ready", "paused", "draft"])(
  "a ticket %s keeps its worktree and its scratch",
  async (status) => {
    ticket(status, 30)
    const kept = [worktree(20), aged(inState("scratch", `notes-${SHORT}`), 60)]
    expect((await tidy(run))?.removed).toEqual([])
    expect(kept.every((path) => existsSync(path))).toBe(true)
  },
)

test("a ticket in progress keeps a worktree nobody touched for ever", async () => {
  ticket("progress", 90)
  const path = worktree(90)
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(path)).toBe(true)
})

test("a ticket closed yesterday keeps everything", async () => {
  ticket("done", 2)
  const path = worktree(20)
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(path)).toBe(true)
})

test("a ticket being worked on here keeps everything, whatever the board says", async () => {
  const id = ticket("done", 60)
  const path = worktree(60)
  const kept = async (why: string) => {
    expect((await tidy(run, { now: true }))?.removed, why).toEqual([])
    expect(existsSync(path), why).toBe(true)
  }
  run.claimed.add(id)
  await kept("in hand")
  run.claimed.clear()
  run.live = () => [id]
  await kept("followed")
  run.live = () => []
  trackSession(run.board, { session: "s-1", ticket: id, handle: {}, job: "" })
  await kept("written down")
  run.board.client.exec("DELETE FROM sessions")
  claim(run.board, id, "validated")
  await kept("claimed")
})

test("a file staged in a worktree says it is not forgotten", async () => {
  ticket("blocked", 60)
  const path = worktree(60)
  const index = join(sh(path, "rev-parse", "--absolute-git-dir"), "index")
  age(1, index)
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(path)).toBe(true)
})

test("an empty board, or one that cannot be read, condemns nothing", async () => {
  const kept = [worktree(90), aged(inState("scratch", `notes-${SHORT}`), 90), aged(inState("worktrees", "stray"), 90)]
  const old = inState("logs", "old.jsonl")
  write(on.state, { "logs/old.jsonl": "log" })
  age(30, old)
  expect((await tidy(run))?.removed, "empty").toEqual([])
  expect(existsSync(old), "the logs need no board").toBe(false)

  ticket("done", 90)
  run.board.client.exec("ALTER TABLE tickets RENAME TO lost")
  expect((await tidy(run, { now: true }))?.removed, "unreadable").toEqual([])
  expect(run.said.join("\n")).toContain("! not tidied: the board could not be read — ")
  expect(kept.every((path) => existsSync(path))).toBe(true)
})

test("the retention can be turned off", async () => {
  ticket("done", 90)
  const kept = [worktree(20), aged(inState("scratch", `notes-${SHORT}`), 90)]
  runner({ clean_done_worktrees: false })
  await tidy(run)
  runner({ clean_done_worktrees: true, log_retention_days: 0 })
  await tidy(run, { now: true })
  expect(kept.every((path) => existsSync(path))).toBe(true)
  // Kept for ever is not dropped at once: a folder of no ticket waits for the other age.
  const young = aged(inState("scratch", "notes-0000000c"), 1)
  await tidy(run, { now: true })
  expect(existsSync(young)).toBe(true)

  runner({ stale_worktree_days: 0 })
  const forgotten = kept[0] ?? ""
  forget(90, forgotten)
  await tidy(run, { now: true })
  expect(existsSync(forgotten)).toBe(true)
})

// -- what its own content keeps ----------------------------------------------

test("changes nobody committed keep the worktree of a done ticket, tracked or not", async () => {
  ticket("done", 60)
  ticket("done", 60, "00000002")
  const edited = worktree(60, SHORT, (at) => write(at, { "README.md": "two\n" }))
  const added = worktree(60, "00000002", (at) => write(at, { "new.txt": "new\n" }))
  expect((await tidy(run))?.removed).toEqual([])
  expect(readFileSync(join(edited, "README.md"), "utf8")).toBe("two\n")
  expect(readFileSync(join(added, "new.txt"), "utf8")).toBe("new\n")
  expect(run.said).toEqual([
    "  ! app-00000002 kept: it has uncommitted changes",
    `  ! app-${SHORT} kept: it has uncommitted changes`,
  ])
})

test("a forgotten worktree is kept for a commit no remote has", async () => {
  ticket("blocked", 60)
  const path = worktree(60, SHORT, (at) => commit(at, { "a.txt": "a" }))
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(join(path, "a.txt"))).toBe(true)
  expect(run.said).toEqual([`  ! app-${SHORT} kept: it holds commits no remote has`])
})

test("a done ticket's worktree is kept for a commit on no branch and no remote", async () => {
  ticket("done", 30)
  const path = worktree(30, SHORT, (at) => {
    sh(at, "checkout", "-q", "--detach")
    commit(at, { "a.txt": "a" })
  })
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(join(path, "a.txt"))).toBe(true)
})

test("a worktree git cannot answer for is kept", async () => {
  ticket("done", 30)
  const path = worktree(30)
  writeFileSync(join(sh(path, "rev-parse", "--absolute-git-dir"), "index"), "broken")
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(path)).toBe(true)
  expect(run.said.join()).toContain("git cannot say whether it has uncommitted changes")
})

test("a clone is nobody's to remove, whatever its age and its ticket", async () => {
  ticket("done", 90)
  const path = inState("worktrees", `copy-${SHORT}`)
  sh(on.root, "clone", "-q", join(on.root, "remote.git"), path)
  age(90, path)
  expect((await tidy(run))?.removed).toEqual([])
  expect(await dropFor(run, new Set([SHORT]))).toEqual({ removed: [], kept: [path] })
  expect(existsSync(join(path, ".git", "HEAD"))).toBe(true)
})

test("a folder no repository knows is kept while its ticket is on the board", async () => {
  ticket("blocked", 90)
  const path = aged(inState("worktrees", `app-${SHORT}`), 90)
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(path)).toBe(true)
})

test("a link is neither followed nor removed", async () => {
  ticket("done", 90)
  const target = aged(join(on.root, "mine"), 90)
  const links = ["worktrees", "scratch"].map((place) => inState(place, `app-${SHORT}`))
  for (const link of links) {
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(target, link)
  }
  expect((await tidy(run))?.removed).toEqual([])
  expect(await dropFor(run, new Set([SHORT]))).toEqual({ removed: [], kept: [] })
  expect(existsSync(join(target, "work.txt")) && links.every((link) => existsSync(link))).toBe(true)
})

test("a link inside a scratch folder goes without what it points at", async () => {
  ticket("done", 90)
  const target = aged(join(on.root, "mine"), 90)
  const scratch = aged(inState("scratch", `app-${SHORT}`), 90)
  symlinkSync(target, join(scratch, "link"))
  age(90, scratch)
  expect((await tidy(run))?.removed).toEqual([scratch])
  expect(existsSync(join(target, "work.txt"))).toBe(true)
})

// -- orphans -----------------------------------------------------------------

test("an orphan that matches its ticket's branch goes, and is said", async () => {
  ticket("done", 30)
  const path = orphaned(worktree(30))
  expect((await tidy(run))?.removed).toEqual([path])
  expect(existsSync(path)).toBe(false)
  expect(run.said).toContain(`  app-${SHORT}: orphaned worktree removed`)
})

test("an orphan holding changes is kept, with the command that puts it aside", async () => {
  ticket("done", 90)
  const path = orphaned(worktree(90, SHORT, (at) => write(at, { "README.md": "not committed\n" })), 90)
  expect((await tidy(run))?.removed).toEqual([])
  expect(await dropFor(run, new Set([SHORT]))).toEqual({ removed: [], kept: [path] })
  expect(readFileSync(join(path, "README.md"), "utf8")).toBe("not committed\n")
  const aside = inState("orphans")
  expect(run.said[0]).toBe(
    `  ! app-${SHORT} kept: an orphaned worktree holding changes never committed (README.md)` +
      ` — mkdir -p ${aside} && mv ${path} ${aside}/`,
  )
})

test("an orphan whose repository is gone cannot be compared, and is kept", async () => {
  ticket("done", 90)
  const path = worktree(90)
  rmSync(clone, { recursive: true })
  age(90, path)
  expect((await tidy(run))?.removed).toEqual([])
  expect(existsSync(join(path, "README.md"))).toBe(true)
  expect(run.said[0]).toContain("the repository it was a worktree of is gone")
})

test("an orphan that cannot be deleted is moved aside, and said to be", async () => {
  ticket("done", 30)
  const path = worktree(30, SHORT, (at) => {
    write(at, { "vendor/lib/a.php": "x" })
    // As a container's files, written as root: nothing in it can be unlinked.
    chmodSync(join(at, "vendor"), 0o500)
  })
  orphaned(path)
  const { removed } = await dropFor(run, new Set([SHORT]))
  const [aside = ""] = run.said.map((line) => line.split("moved aside to ")[1] ?? "").filter(Boolean)
  onTestFinished(() => chmodSync(join(aside, "vendor"), 0o700))
  expect(removed).toEqual([path])
  expect(existsSync(path)).toBe(false)
  expect(dirname(aside)).toBe(inState("leftovers"))
  expect(existsSync(join(aside, "vendor", "lib"))).toBe(true)
})

// -- a project deleted -------------------------------------------------------

test("a deleted project's tickets take their folders with them, and nobody else's", async () => {
  ticket("blocked", 1)
  const other = worktree(1, "00000002")
  const path = worktree(1)
  const dirty = worktree(1, "00000003", (at) => write(at, { "README.md": "two\n" }))
  const scratch = aged(inState("scratch", `notes-${SHORT}`), 1)
  expect(await dropFor(run, new Set([SHORT, "00000003"]))).toEqual({ removed: [path, scratch], kept: [dirty] })
  expect(existsSync(other) && existsSync(clone)).toBe(true)
})

// -- temporary folders and Docker --------------------------------------------

test("stale temporary folders go, and one still written in stays", async () => {
  const cache = join(on.root, "cache")
  const gone = [aged(join(tmpRoot(), "session-a"), 2), aged(join(cache, "tmp-ponos"), 1), aged(join(cache, "pt"), 1)]
  const busy = aged(join(cache, "tmpabc"), 1)
  age(0, join(busy, "work.txt")) // the folder's own date is a day old
  const mine = aged(join(on.root, "mine"), 30)
  symlinkSync(mine, join(cache, "tmplink"))
  const kept = [busy, mine, aged(join(tmpRoot(), "session-b"), 0.01), aged(join(cache, "pip"), 30)]
  // This cache is not `~/.cache`: the folder around it is nobody's home.
  kept.push(aged(join(on.root, "tmp-of-mine"), 30))

  runner({ tmp_retention_hours: 0 })
  expect(await tidy(run)).toMatchObject({ tmp: 0 })
  expect(gone.every((path) => existsSync(path))).toBe(true)
  runner({ tmp_retention_hours: 1 })
  expect(await tidy(run, { now: true })).toMatchObject({ tmp: 3, freed: 3000 })
  expect(gone.some((path) => existsSync(path))).toBe(false)
  expect(kept.every((path) => existsSync(path))).toBe(true)
  expect(await tmpSize()).toBe(2000)
})

test("the home's own tmp folders go when the cache is the usual one", async () => {
  vi.stubEnv("XDG_CACHE_HOME", undefined)
  const gone = aged(join(on.root, "tmpdir"), 1)
  const kept = aged(join(on.root, "pt"), 30)
  mkdirSync(join(on.root, ".cache"), { recursive: true })
  expect(await tidy(run)).toMatchObject({ tmp: 1 })
  expect([existsSync(gone), existsSync(kept)]).toEqual([false, true])
})

test("Docker is pruned once a tidy, unless the key says no", async () => {
  expect(await tidy(run, { now: true }), "no docker here").toMatchObject({ docker: false })
  const docker = fake(on, "docker", [{ when: "prune" }])
  runner({ docker_prune: false })
  expect(await tidy(run, { now: true })).toMatchObject({ docker: false })
  expect(docker.calls()).toEqual([])
  runner({ docker_prune: RUNNER.docker_prune })
  expect(await tidy(run, { now: true })).toMatchObject({ docker: true })
  expect(docker.calls().map((call) => call.args[0])).toEqual(["image", "builder", "volume"])
})

// -- rows --------------------------------------------------------------------

test("the MCP clients nobody authorised are forgotten, whatever the retention says", async () => {
  runner({ log_retention_days: 0 })
  const oauth = new OAuth(run.board)
  const { client_id } = oauth.register({ redirect_uris: ["https://x.example/cb"] })
  run.board.client.exec("UPDATE mcp_clients SET created_at = '2026-01-01T00:00:00+00:00'")
  expect(await tidy(run)).toMatchObject({ records: 1 })
  expect(oauth.client(client_id)).toBeNull()
})

test("rows that cannot be pruned are said, and stop nothing else", async () => {
  const gone = aged(join(on.root, "cache", "tmp-ponos"), 1)
  run.board.client.exec("DROP TABLE mcp_calls")
  expect(await tidy(run)).toMatchObject({ records: 0, tmp: 1 })
  expect(run.said[0]).toContain("! ponos.db not pruned: ")
  expect(existsSync(gone)).toBe(false)
})

// -- the logs' ceiling -------------------------------------------------------

/** A log of a ticket, 600 kB. */
function log(name: string, days: number): string {
  write(on.state, { [`logs/${name}`]: "x".repeat(600_000) })
  age(days, inState("logs", name))
  return inState("logs", name)
}

test("the logs' ceiling spares the tickets in use", async () => {
  const shorts = ["blocked", "validated", "review", "progress", "done"].map((status, index) => {
    const short = `aaaaaaa${index}`
    ticket(status, 1, short)
    return short
  })
  const going = ticket("done", 1, "aaaaaaa8")
  run.claimed.add(going)
  const kept = [...shorts.slice(0, 4), "aaaaaaa8"].map((short) => log(`20261101-000001-${short}.jsonl`, 20))
  kept.push(log("ponos.log", 30))
  const done = log(`20261101-000003-${shorts[4]}.jsonl`, 10)
  runner({ log_max_mb: 1 })
  const found = await rotateLogs(run)
  expect(found).toMatchObject({ removed: 1, blocked: true })
  expect(lastRotation()).toEqual(found)
  expect(existsSync(done)).toBe(false)
  expect(kept.every((path) => existsSync(path))).toBe(true)
})

test("a board that cannot be read rotates no log, and is not asked under the ceiling", async () => {
  const kept = [log(`20261101-000001-${SHORT}.jsonl`, 20), log("20261101-000002-00000002.jsonl", 20)]
  run.board.client.exec("ALTER TABLE tickets RENAME TO lost")
  expect(await rotateLogs(run)).toMatchObject({ removed: 0, size: 1_200_000 })
  expect(run.said).toEqual([])
  runner({ log_max_mb: 1 })
  expect(await rotateLogs(run)).toBeNull()
  expect(run.said[0]).toContain("! logs not rotated: the board could not be read — ")
  expect(kept.every((path) => existsSync(path))).toBe(true)
})

// -- sizes -------------------------------------------------------------------

test("what each place holds is measured, links not followed", async () => {
  aged(inState("worktrees", "a"), 1)
  aged(inState("worktrees", "b", "deep"), 1)
  write(inState("worktrees", "b"), { more: "x" })
  symlinkSync(aged(join(on.root, "mine"), 1), inState("worktrees", "b", "link"))
  const link = lstatSync(inState("worktrees", "b", "link")).size
  expect(await worktreeSizes()).toEqual([{ name: "b", size: 1001 + link }, { name: "a", size: 1000 }])
  expect(await placeSizes({ logs: 7 })).toEqual({ worktrees: 2001 + link, logs: 7, scratch: 0 })
  expect([999, 12_000, 1_500_000, 25_000_000_000].map(human)).toEqual(["999 B", "12 kB", "1.5 MB", "25 GB"])
})
