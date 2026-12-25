/**
 * Putting a newer version in use, or leaving this one there — the installing half of `update.py`.
 *
 * Never half of it. The new version is a directory of its own, `app-<commit>`, beside the one
 * in use; it is given its Node and tried on a copy of the board (`trial.js`), and only then
 * does `app`, the link every launcher follows, name it — in one rename. One that does not
 * start is never named; one whose launcher and units cannot be written is taken back.
 *
 * A release is an archive somebody built and tested. A commit of the branch has none, so it
 * is built here, by its own `packaging/build.sh`.
 *
 * The version replaced stays, for what still runs on it and for going back, and so does the
 * Python version this installation came from (`crossing.json`).
 */

import { createHash } from "node:crypto"
import { existsSync, globSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { firstLine } from "@ponos/core"
import { FOLLOW_FILE, Http, inContainer, installation, releaseIn, VERSION_PREFIX, which } from "@ponos/core/agent"
import { Busy, installing } from "@ponos/db"
import { CONTAINER, describe, type Installed, installed, isStale, type Look, look, remember } from "@ponos/db/versions"

import { missingChromium } from "../browser/chromium.ts"
import { complaint, git } from "../git/repository.ts"
import { type Result, run } from "../shell.ts"
import { launcher, leftAlone, ownsUnits, writeLauncher, writeUnits } from "./files.ts"
import { check, source } from "./remote.ts"

/** In seconds: a first build downloads the packages of the console. */
const BUILDING = 1800

class Failed extends Error {}

function must(said: Result, what: string): Result {
  if (!said.ok) throw new Failed(`${what}: ${complaint(said, `it ended on ${said.code}`).split("\n").at(-1)}`)
  return said
}

const remove = (path: string) => rmSync(path, { recursive: true, force: true })

/** Where the archives of the releases are; a test, or a mirror, names another place. */
function archives(repository: string): string {
  const [, page = ""] = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(repository) ?? []
  return process.env["PONOS_RELEASES"] || (page && `https://github.com/${page}/releases/download`)
}

async function downloaded(http: Http, address: string): Promise<Buffer> {
  const { body, status } = await http.send("GET", address, { timeout: 120 })
  if (status !== 200) throw new Failed(`${address}: ${status}`)
  return body
}

/** The archive of a release, its sum checked before a byte of it is unpacked. */
async function unpacked(target: string, { latest, tag }: Look, repository: string): Promise<void> {
  const address = `${archives(repository)}/${tag}/ponos-${tag}.tar.gz`
  const http = new Http()
  const [sum = ""] = (await downloaded(http, `${address}.sha256`)).toString().trim().split(/\s+/)
  const archive = await downloaded(http, address)
  if (createHash("sha256").update(archive).digest("hex") !== sum) throw new Failed(`${address}: the SHA-256 is not the one published`)
  mkdirSync(target)
  const file = join(target, "archive.tar.gz")
  writeFileSync(file, archive)
  must(await run(["tar", "-xzf", file, "-C", target, "--strip-components=1"]), "the archive could not be unpacked")
  rmSync(file)
  if (releaseIn(target)?.commit !== latest) throw new Failed(`${address} was not made from ${tag}`)
}

async function built(target: string, commit: string, { versions, current }: Installed): Promise<void> {
  const folder = await source(versions, current)
  const checkout = join(versions, "source-building")
  remove(checkout)
  await git(["worktree", "prune"], folder)
  try {
    must(await git(["worktree", "add", "--quiet", "--detach", checkout, commit], folder), "the commit could not be checked out")
    if (!existsSync(join(checkout, "packaging", "build.sh"))) throw new Failed("this commit has no packaging/build.sh")
    must(await run(["sh", join(checkout, "packaging", "build.sh"), target], { timeout: BUILDING }), "the commit could not be built")
  } finally {
    remove(checkout)
    await git(["worktree", "prune"], folder)
  }
}

/** The new version in its directory, its Node beside it, tried on a copy of the board. */
async function prepared(version: string, found: Look, own: Installed): Promise<void> {
  const staging = `${version}.partial`
  remove(staging)
  try {
    if (found.tag) await unpacked(staging, found, own.current.repository)
    else await built(staging, found.latest, own)
    const follow = join(own.current.root, FOLLOW_FILE)
    if (existsSync(follow)) writeFileSync(join(staging, FOLLOW_FILE), readFileSync(follow))
    must(await run(["sh", join(staging, "setup.sh")]), "its Node could not be installed")
    renameSync(staging, version)
  } finally {
    remove(staging)
  }
  const program = (...words: string[]) => run([join(version, ".node", "bin", "node"), ...words])
  must(await program(join(version, "dist", "trial.js")), "the new version does not start")
  // Another Playwright wants another Chromium: kept for whoever has one, and worth no failure.
  if (!missingChromium()) await program(join(version, "dist", "main.js"), "extras", "add", "browser")
}

/** Point the link at `version` in one rename: a launcher reads one or the other. */
function switchTo(app: string, version: string): void {
  const scratch = `${app}.${process.pid}.link`
  rmSync(scratch, { force: true })
  // Relative, so that the whole directory can move without breaking it.
  symlinkSync(basename(version), scratch)
  renameSync(scratch, app)
}

async function regenerate(app: string): Promise<void> {
  writeLauncher(app)
  if (which("systemctl") && writeUnits(app)) await run(["systemctl", "--user", "daemon-reload"], { timeout: 30 })
}

/** The Python version this installation came from, which going back needs. */
function cameFrom(versions: string): string {
  try {
    const { python } = JSON.parse(readFileSync(join(versions, "crossing.json"), "utf8")) as { python?: unknown }
    return typeof python === "string" ? python : ""
  } catch {
    return ""
  }
}

/** Drop the versions nothing goes back to, and the Nodes none of the others runs on. */
export function prune(versions: string, keep: readonly string[]): void {
  const kept = new Set([...keep.map((path) => basename(path)), cameFrom(versions)])
  const names = globSync(`${VERSION_PREFIX}*`, { cwd: versions })
  for (const name of names) if (!kept.has(name)) remove(join(versions, name))
  const used = new Set<string>()
  for (const name of kept) {
    try {
      used.add(basename(readlinkSync(join(versions, name, ".node"))))
    } catch {
      // A Python version, or one gone already.
    }
  }
  const nodes = join(versions, "node")
  for (const name of existsSync(nodes) ? readdirSync(nodes) : []) if (!used.has(name)) remove(join(nodes, name))
}

/** Put `found.latest` in use, or leave what is there. "" or what went wrong. */
export async function install(state: string, found: Look, own: Installed): Promise<string> {
  const { app, versions } = own
  const previous = realpathSync(app)
  let version = join(versions, `${VERSION_PREFIX}${found.latest.slice(0, 12)}`)
  // The name is taken by what is in use, or kept to go back to: never written over.
  if (existsSync(version)) version += `-${Math.floor(Date.now() / 1000)}`
  const still = `still on ${found.current.slice(0, 8)}`
  try {
    await prepared(version, found, own)
  } catch (error) {
    remove(version)
    return `${firstLine(error)} — ${still}`
  }
  try {
    switchTo(app, version)
    await regenerate(app)
  } catch (error) {
    const problem = `the installed files could not be regenerated: ${firstLine(error)}`
    try {
      switchTo(app, previous)
      await regenerate(app)
    } catch (worse) {
      return `${problem} — and going back failed: ${firstLine(worse)}`
    }
    remove(version)
    return `${problem} — ${still}`
  }
  remember(state, look({ current: found.latest, latest: found.latest, tag: found.tag }))
  prune(versions, [version, previous])
  return ""
}

/** In seconds, for a console asked to stop: its open streams close first. */
const STOPPING = 15

/**
 * Put the console on the version that just landed, if it runs: alone of what this installation
 * starts, it answers for weeks from the version it started on, whose directory the second
 * update from there removes. One that was turned off stays off.
 */
export async function restartConsole({ app, versions }: Installed, state: string): Promise<void> {
  // Asked, as `install.sh` does: a container often has the command, and nothing behind it.
  if (which("systemctl") && (await run(["systemctl", "--user", "show-environment"], { timeout: 30 })).ok) {
    if (ownsUnits(app)) await run(["systemctl", "--user", "try-restart", "ponos-web.service"], { timeout: 60 })
    return
  }
  // The agent `install.sh` loads on a Mac: one that is not loaded is an error, and nothing else.
  if (process.platform === "darwin") {
    await run(["launchctl", "kickstart", "-k", `gui/${process.getuid?.()}/app.ponos.web`], { timeout: 60 })
    return
  }
  await restartBackground(app, versions, join(state, "web"))
}

/** Where there is neither, what `install.sh` started in the background, by the number it left. */
async function restartBackground(app: string, versions: string, folder: string): Promise<void> {
  const binary = launcher(app)
  const pid = existsSync(join(folder, "serve.pid")) ? Number(readFileSync(join(folder, "serve.pid"), "utf8")) : 0
  // The number may have gone to somebody else's process since.
  const ours = async () => {
    const { out } = await run(["ps", "-p", String(pid), "-o", "args="], { timeout: 10 })
    return out.includes(`${versions}/`) && out.includes("/@ponos/console/server.js")
  }
  if (!binary || !Number.isInteger(pid) || pid <= 1 || !(await ours())) return
  process.kill(pid, "SIGTERM")
  for (let waited = 0; await ours(); waited += 0.2) {
    if (waited >= STOPPING) process.kill(pid, "SIGKILL")
    await sleep(200)
  }
  // Through a shell that ends: a daemon that restarts would never reap a child of its own.
  const start = `umask 077; cd; nohup "$1" service run >>"$2/serve.log" 2>&1 </dev/null & echo $! >"$2/serve.pid"`
  await run(["sh", "-c", start, "sh", binary, folder], { timeout: 30 })
}

export interface Updating {
  state: string
  channel: string
  say: (line: string) => void
  own?: Installed | null
}

/**
 * Ask the remote and install what is newer, alone; what was put in place, null for nothing.
 * The caller says it and has the daemon restart: what runs is not touched.
 */
export async function update({ channel, own = installed(), say, state }: Updating): Promise<Look | null> {
  if (inContainer(installation())) {
    say(`  ! ${CONTAINER}`)
    return null
  }
  let held: ReturnType<typeof installing>
  try {
    held = installing(state)
  } catch (error) {
    if (!(error instanceof Busy)) throw error
    say(`  ! not installed now: ${error.message}`)
    return null
  }
  try {
    const found = await check(state, channel, own)
    if (found.reason) say(`  ! version not checked: ${found.reason}`)
    if (found.reason || !own || !isStale(found)) return null
    say(`  ↑ a newer version is out (${describe(found)}) — installing`)
    const failed = await install(state, found, own)
    if (failed) {
      say(`  ! update failed: ${failed}`)
      return null
    }
    for (const line of leftAlone(own.app)) say(`  ! ${line}`)
    return found
  } finally {
    held.release()
  }
}
