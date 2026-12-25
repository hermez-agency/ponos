/**
 * The version these files are, when they are a packed one rather than a checkout.
 *
 * `scripts/pack.mjs` writes `release.json` at the root of what it packs, and nothing else
 * does: finding it above this module is what tells an installation from a repository. The
 * console's server is one bundle and the rest are separate files, so it is looked for
 * upwards rather than at a known depth.
 */

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, join } from "node:path"

import { inContainer, type Installation, installation, variable } from "./paths.ts"

export interface Release {
  /** Where it was unpacked. */
  root: string
  /** What `ponos --version` says: the number, and the commit when it is not the number's own. */
  version: string
  commit: string
  /** When its commit was made, and what its message says first. */
  date: string
  subject: string
  /** Where newer versions are looked for: a git address. */
  repository: string
  /** The branch followed when `runner.update_channel` is `main`. */
  branch: string
  /** Why nothing is followed, "" when something is: a tag somebody chose, a copy. */
  pinned: string
}

export const RELEASE_FILE = "release.json"
/** What whoever installed it said over that: another repository, a branch, or nothing to follow. */
export const FOLLOW_FILE = "follow.json"
/** What the name of a version's directory starts with, beside the link that names the one in use. */
export const VERSION_PREFIX = "app-"

const text = (value: unknown): string => (typeof value === "string" ? value : "")

function written(root: string, file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(join(root, file), "utf8")) as Record<string, unknown>
  } catch {
    return null
  }
}

/** The release unpacked in `root`, null when there is none to read. */
export function releaseIn(root: string): Release | null {
  const said = written(root, RELEASE_FILE)
  if (!said) return null
  const chosen = written(root, FOLLOW_FILE) ?? {}
  return {
    root,
    version: text(said["version"]),
    commit: text(said["commit"]),
    date: text(said["date"]),
    subject: text(said["subject"]),
    repository: text(chosen["repository"]) || text(said["repository"]),
    branch: text(chosen["branch"]) || "main",
    pinned: text(chosen["pinned"]),
  }
}

function above(folder: string, name: string): string {
  if (existsSync(join(folder, name))) return folder
  const parent = dirname(folder)
  return parent === folder ? "" : above(parent, name)
}

let found: Release | null | undefined

/** This program's own release; null for a checkout. */
export function release(): Release | null {
  if (found === undefined) {
    const root = above(import.meta.dirname, RELEASE_FILE)
    found = root ? releaseIn(root) : null
  }
  return found
}

/** The commit this code is, as the header and `ponos --version` say it. */
export type Running = Pick<Release, "commit" | "date" | "subject" | "version">

/**
 * The version that runs: the number, and the commit when it is not the number's own —
 * `0.1.0+1a2b3c4`, since between two releases the number alone says little. A packed version
 * was told; a checkout asks git, and is `number` alone where git does not answer.
 */
export function running(number: string): Running {
  const own = release()
  if (own?.version) return { version: own.version, commit: own.commit, date: own.date, subject: own.subject }
  const root = above(import.meta.dirname, ".git")
  const git = (...words: string[]) =>
    execFileSync("git", words, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 }).trim()
  try {
    if (!root) throw new Error("not a checkout")
    const [short = "", commit = "", date = "", subject = ""] = git("log", "-1", "--format=%h%x1f%H%x1f%cI%x1f%s").split("\x1f")
    const tagged = git("tag", "--points-at", "HEAD").split("\n").includes(number)
    return { version: tagged ? number : `${number}+${short}`, commit, date, subject }
  } catch {
    // No git, or a copy it will not read: the number alone.
    return { version: number, commit: "", date: "", subject: "" }
  }
}

/** The `ponos` command of this very version, for Node to run; "" where it was not built. */
export function program(): string {
  const own = release()
  const checkout = own ? "" : above(import.meta.dirname, "pnpm-workspace.yaml")
  const path = own ? join(own.root, "dist", "main.js") : checkout && join(checkout, "apps", "cli", "dist", "main.js")
  return path && existsSync(path) ? path : ""
}

/** Where `install.sh` puts the versions, `app` that names the one in use, and the Nodes they run on. */
export function versionsDir(home: string = homedir()): string {
  return join(home, ".local", "share", "ponos")
}

function followed(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/**
 * Whether that release is one of the versions `install.sh` put there. Links followed on both
 * sides: Node names a module by its real path, and a home or its `.local` may be reached through one.
 */
export function isInPlace(own: Release, home: string = homedir()): boolean {
  return basename(own.root).startsWith(VERSION_PREFIX) && followed(dirname(own.root)) === followed(versionsDir(home))
}

/** Set around a version that is being tried on a copy of the state, before it is put in use. */
export const TRIAL_VARIABLE = "PONOS_TRIAL"

/**
 * Whether this program is the installed Ponos, whose state it may then open: a version in
 * its place, or the image. A packed version anywhere else is still a stranger to it, and so
 * is one on trial.
 */
export function isInstalled(machine: Installation = installation(), own: Release | null = release()): boolean {
  if (!own || variable(machine, TRIAL_VARIABLE)) return false
  if (inContainer(machine)) return true
  return isInPlace(own, machine.home)
}
