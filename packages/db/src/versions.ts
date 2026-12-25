/**
 * Where the installed version is, and what the last look at the remote found — `update.py`.
 *
 * Here for the daemon, which looks and installs, and for the console, which says what it found.
 */

import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

import { isInPlace, type Release, release, releaseIn } from "@ponos/core/agent"
import { privateDir, writeAtomic } from "./disk.ts"

/** What a container says instead of updating itself, and what to type instead. */
export const CONTAINER = "this is a container: a new version is a new image — docker compose pull && docker compose up -d"

/** What replaces a version: its directory, the link that names the one in use, and what it is. */
export interface Installed {
  /** `~/.local/share/ponos`. */
  versions: string
  /** The link: what the launcher runs. */
  app: string
  /** The one in use, which may already be newer than the one asking. */
  current: Release
}

/** The installation this program is one version of; null for a checkout, or a version unpacked elsewhere. */
export function installed(own: Release | null = release(), home = homedir()): Installed | null {
  if (!own || !isInPlace(own, home)) return null
  const versions = dirname(own.root)
  const app = join(versions, "app")
  if (!lstatSync(app, { throwIfNoEntry: false })?.isSymbolicLink() || !existsSync(app)) return null
  return { versions, app, current: releaseIn(realpathSync(app)) ?? own }
}

export interface Look {
  current: string
  latest: string
  /** Why it could not be told, "" when it was. */
  reason: string
  /** The release `latest` is, on the release channel. */
  tag: string
  /** How many commits `latest` has that `current` has not, and their subjects, newest first. */
  behind: number
  commits: string[]
}

export const look = (said: Partial<Look> = {}): Look => ({
  current: "",
  latest: "",
  reason: "",
  tag: "",
  behind: 0,
  commits: [],
  ...said,
})

/** Only when both sides are known and differ: a missing answer is no reason to reinstall. */
export const isStale = ({ current, latest }: Look): boolean => current !== "" && latest !== "" && current !== latest

/** “1a2b3c4d → 2.1.0 (5e6f7a8b)”, or the two commits when there is no tag. */
export function describe({ current, latest, tag }: Look): string {
  const target = latest.slice(0, 8)
  return `${current.slice(0, 8)} → ${tag ? `${tag} (${target})` : target}`
}

const stamp = (state: string): string => join(state, "update.json")

function kept(state: string): Record<string, unknown> {
  try {
    const said: unknown = JSON.parse(readFileSync(stamp(state), "utf8"))
    return typeof said === "object" && said !== null ? (said as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** What the last look found; nothing known yet reads as up to date. */
export function remembered(state: string): Look {
  const said = kept(state)
  const text = (key: string) => (typeof said[key] === "string" ? said[key] : "")
  const commits = Array.isArray(said["commits"]) ? said["commits"].map(String) : []
  return { current: text("current"), latest: text("latest"), reason: text("reason"), tag: text("tag"), behind: Number(said["behind"]) || 0, commits }
}

/**
 * Written whether the look succeeded or not: a remote out of reach is asked once an interval
 * like any other. The same file, and the same words, as the Python's. With `clock` off the
 * moment of the last look is left as it was.
 */
export function remember(state: string, found: Look, { clock = true } = {}): void {
  const checked = clock ? Date.now() / 1000 : Number(kept(state)["checked_at"]) || 0
  writeAtomic(join(privateDir(state), "update.json"), JSON.stringify({ checked_at: checked, ...found }))
}

/** Has the interval passed since the last look? Never looked is due at once. */
export function isDue(state: string, seconds: number): boolean {
  return Date.now() / 1000 - (Number(kept(state)["checked_at"]) || 0) >= seconds
}

/** The last look, when it still describes what is installed: it may have been moved since. */
export function waiting(state: string, own: Installed | null = installed()): Look {
  const said = remembered(state)
  const here = own?.current.commit
  if (!isStale(said) || !here || here === said.current) return said
  return look({ current: here, latest: here, tag: here === said.latest ? said.tag : "" })
}
