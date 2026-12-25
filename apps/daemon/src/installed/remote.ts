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
 * It only ever goes forward: an installation past the newest tag stays where it is.
 */

import { closeSync, existsSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { firstLine } from "@ponos/core"
import { inContainer, installation, type Release } from "@ponos/core/agent"
import { flock, openPrivate } from "@ponos/db"
import { CONTAINER, type Installed, installed, isStale, type Look, look, remember } from "@ponos/db/versions"

import { complaint, git } from "../git/repository.ts"
import type { Result } from "../shell.ts"

/** The subjects kept for the header: enough to read what is coming, not a log. */
const LISTED = 30
const TAG = /^(\d+)\.(\d+)\.(\d+)$/

class NoAnswer extends Error {}

const order = (one: number[], other: number[]) => one.map((part, at) => part - (other[at] ?? 0)).find(Boolean) ?? 0

/** The highest `X.Y.Z` of those, "" for none; a pre-release is not one. */
export function newestRelease(tags: readonly string[]): string {
  const numbered = tags.flatMap((tag) => {
    const [, ...parts] = TAG.exec(tag.trim()) ?? []
    return parts.length > 0 ? [{ tag: tag.trim(), parts: parts.map(Number) }] : []
  })
  return numbered.toSorted((one, other) => order(one.parts, other.parts)).at(-1)?.tag ?? ""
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
  const tag = channel === "main" ? "" : newestRelease((await said("tag", "--list")).split("\n"))
  if (channel !== "main" && !tag) {
    return look({
      reason:
        "no release tagged yet (X.Y.Z) — nothing to update to; " +
        'runner.update_channel = "main" follows every commit instead',
    })
  }
  const latest = await said("rev-parse", tag ? `refs/tags/${tag}^{commit}` : `refs/heads/${release.branch}`)
  if (!latest || !current) return look({ reason: "nothing to compare" })
  if (tag && latest !== current && (await git(["merge-base", "--is-ancestor", latest, current], folder)).ok) {
    return look({ current, latest: current, tag })
  }
  const found = look({ current, latest, tag })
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
