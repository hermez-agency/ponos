/**
 * What is installed, against what the remote has — the check of `update.py`.
 *
 * An installed version is an archive, not a clone. What git answered from the clone — which
 * tag is the newest, whether it comes after what runs here, what it brings — it answers from
 * a repository of commits alone, `source.git`, 5 MB beside the versions.
 *
 * A release of this Ponos is tagged `X.Y.Z`, without the `v` of the Python's: an older
 * Python version, which only knows the latter, goes first to the last of its own, the one
 * that knows how to hand over.
 *
 * A micro-version, `X.Y.Z-next.N`, is what each green commit of `main` gets: a pre-release of
 * the patch after the last stable, which the stable channel does not see. Its tag comes minutes
 * before its archive, at every merge, and stays without one when an installation proof fails:
 * one that has none yet is passed over for the one before.
 *
 * It only ever goes forward, on every channel that follows tags: an installation past the newest
 * one stays where it is, until a version contains the commit it runs.
 */

import { closeSync, existsSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { firstLine } from "@ponos/core"
import { Http, inContainer, installation, type Release } from "@ponos/core/agent"
import { flock, openPrivate } from "@ponos/db"
import { CONTAINER, type Installed, installed, isStale, type Look, look, remember } from "@ponos/db/versions"

import { complaint, git } from "../git/repository.ts"
import type { Result } from "../shell.ts"

/** The subjects kept for the header: enough to read what is coming, not a log. */
const LISTED = 30
const TAG = /^(\d+)\.(\d+)\.(\d+)(?:-next\.(\d+))?$/

class NoAnswer extends Error {}

const order = (one: number[], other: number[]) => one.map((part, at) => part - (other[at] ?? 0)).find((apart) => apart !== 0 && !Number.isNaN(apart)) ?? 0

/** Those of these tags that `channel` follows, the newest first: `X.Y.Z` alone, but on `next`. */
export function versionsOf(tags: readonly string[], channel = "release"): string[] {
  const numbered = tags.flatMap((tag) => {
    const [, major, minor, patch, count] = TAG.exec(tag.trim()) ?? []
    if (!major || (count && channel !== "next")) return []
    // A stable version comes after every one that led to it.
    return [{ tag: tag.trim(), parts: [major, minor, patch, count ?? Infinity].map(Number) }]
  })
  return numbered.toSorted((one, other) => order(other.parts, one.parts)).map(({ tag }) => tag)
}

/** Where the archive of a version is; a test, or a mirror, names another place than GitHub's releases. */
export function archiveOf(repository: string, tag: string): string {
  const [, page = ""] = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(repository) ?? []
  const releases = process.env["PONOS_RELEASES"] || (page && `https://github.com/${page}/releases/download`)
  return `${releases}/${tag}/ponos-${tag}.tar.gz`
}

/** Whether a micro-version is out; a stable one is taken at its word, as it always was. */
async function isOut(repository: string, tag: string): Promise<boolean> {
  if (!tag.includes("-")) return true
  return (await new Http().send("GET", `${archiveOf(repository, tag)}.sha256`)).status !== 404
}

function done(said: Result): void {
  if (!said.ok) throw new NoAnswer(`git: ${firstLine(complaint(said))}`)
}

const FETCH_SECONDS = 300

/**
 * One fetch at a time in `source.git`, `update.fetching` of the Python: the daemon and a command
 * look on their own, and git does not wait for another git. Asked for again rather than waited
 * on: `flock` would hold the whole daemon.
 */
async function alone<T>(versions: string, work: () => Promise<T>): Promise<T> {
  const descriptor = openPrivate(join(versions, "source.lock"), "a")
  try {
    for (let left = FETCH_SECONDS * 5; !flock(descriptor, { wait: false }); left -= 1) {
      if (left <= 0) throw new NoAnswer("another look at the remote does not end")
      await sleep(200)
    }
    return await work()
  } finally {
    closeSync(descriptor)
  }
}

/** The repository the commits are read in, up to date. */
export const source = (versions: string, from: Pick<Release, "branch" | "repository">): Promise<string> =>
  alone(versions, () => fetched(versions, from))

async function fetched(versions: string, { branch, repository }: Pick<Release, "branch" | "repository">): Promise<string> {
  const folder = join(versions, "source.git")
  const quiet = { environment: { GIT_TERMINAL_PROMPT: "0" }, timeout: FETCH_SECONDS }
  if (!existsSync(join(folder, "HEAD"))) {
    done(await git(["init", "--quiet", "--bare", folder], versions))
    done(await git(["config", "remote.origin.promisor", "true"], folder))
    done(await git(["config", "remote.origin.partialclonefilter", "blob:none"], folder))
  }
  done(await git(["config", "remote.origin.url", repository], folder))
  const wanted = [`+refs/heads/${branch}:refs/heads/${branch}`, "+refs/tags/*:refs/tags/*"]
  done(await git(["fetch", "--quiet", "--filter=blob:none", "origin", ...wanted], folder, quiet))
  return folder
}

async function compared({ versions, current: { commit: current, ...release } }: Installed, channel: string): Promise<Look> {
  if (release.pinned) return look({ reason: `${release.pinned} — nothing to follow` })
  const folder = await source(versions, release)
  const said = async (...words: string[]) => (await git(words, folder)).out
  const tags = channel === "main" ? [""] : versionsOf((await said("tag", "--list")).split("\n"), channel)
  if (tags.length === 0) {
    return look({
      reason:
        "no release tagged yet (X.Y.Z) — nothing to update to; " +
        'runner.update_channel = "main" follows every commit instead',
    })
  }
  let found = look({ reason: "no version is published yet" })
  for (const tag of tags) {
    const latest = await said("rev-parse", tag ? `refs/tags/${tag}^{commit}` : `refs/heads/${release.branch}`)
    if (!latest || !current) return look({ reason: "nothing to compare" })
    // The one in use is not that version, but one past it: it has no tag to say.
    if (tag && latest !== current && (await git(["merge-base", "--is-ancestor", latest, current], folder)).ok) return look({ current, latest: current })
    if (latest !== current && !(await isOut(release.repository, tag))) continue
    found = look({ current, latest, tag })
    break
  }
  const { latest } = found
  if (!isStale(found)) return found
  const span = `${current}..${latest}`
  const subjects = await said("log", `--max-count=${LISTED}`, "--format=%s", span)
  return { ...found, behind: Number(await said("rev-list", "--count", span)) || 0, commits: subjects ? subjects.split("\n") : [] }
}

/**
 * Never throws: a remote that hangs is an answer like any other. With `clock` off, the
 * daemon's own next look stays due when it was: a console asks far more often.
 */
export async function check(state: string, channel: string, own: Installed | null = installed(), { clock = true } = {}): Promise<Look> {
  if (inContainer(installation())) return look({ reason: CONTAINER })
  if (!own) return look({ reason: "this Ponos was not installed by install.sh — nothing to follow" })
  let found: Look
  try {
    found = await compared(own, channel)
  } catch (error) {
    found = look({ reason: `version not checked: ${firstLine(error)}` })
  }
  remember(state, found, { clock })
  return found
}
