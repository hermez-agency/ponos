import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"

import { release } from "@ponos/core/agent"

import manifest from "../package.json" with { type: "json" }

/** The number and the commit, `0.1.0+1a2b3c4`: between two releases the number alone says little. */
export function version(): string {
  // A packed version was told what it is; a checkout asks git.
  const packed = release()?.version
  if (packed) return packed
  const root = join(import.meta.dirname, "../../..")
  const git = (...words: string[]) =>
    execFileSync("git", words, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000 }).trim()
  if (!existsSync(join(root, ".git"))) return manifest.version
  try {
    const tagged = git("tag", "--points-at", "HEAD").split("\n").includes(manifest.version)
    return tagged ? manifest.version : `${manifest.version}+${git("log", "-1", "--format=%h")}`
  } catch {
    // No git, or a copy it will not read: the number alone.
    return manifest.version
  }
}
