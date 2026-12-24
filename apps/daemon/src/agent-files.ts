/**
 * What an agent's tools leave in a worktree, kept out of the commits — `agent_files.py`.
 *
 * A repository says how it is worked on in `AGENTS.md`, which most agents read; Claude Code
 * reads only `CLAUDE.md`. So the worktree is given one that imports the other, and nothing
 * commits it. The exclusions go in `info/exclude` and not in `.gitignore`, which is the
 * project's: git reads it in the folder all the worktrees share, and it never hides a file
 * the repository tracks.
 *
 * An exclusion does not stop a `git add -f`. What a branch *adds* is therefore read again
 * before the push, commit by commit: a file a later commit takes back stays readable in the
 * history. Changing or removing a `CLAUDE.md` the repository already had is its own business.
 */

import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { lines, trim, trimEnd } from "@ponos/core"

import { git } from "./git/repository.ts"
import { absolute } from "./shell.ts"

export const AGENTS_FILE = "AGENTS.md"
export const CLAUDE_FILE = "CLAUDE.md"
const POINTER = `@${AGENTS_FILE}\n`

/** As `info/exclude` spells them, from the root of the repository; a folder ends on a slash. */
const EXCLUDED = ["/.claude/", "/skills-lock.json", `/${CLAUDE_FILE}`, "/CLAUDE.local.md"]

export const BEGIN = "# >>> ponos: agent files stay out of commits"
const END = "# <<< ponos"
const BLOCK = `${[BEGIN, ...EXCLUDED, END].join("\n")}\n`

/** The text of a file, null when it is not there. */
function textOf(path: string): string | null {
  try {
    return readFileSync(path, "utf8")
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null
    throw error
  }
}

/** The `info/exclude` git reads for that worktree; "" outside a repository. */
export async function excludeFile(worktree: string): Promise<string> {
  const found = await git(["rev-parse", "--git-path", "info/exclude"], worktree)
  return found.ok && found.out ? absolute(found.out, worktree) : ""
}

/** Put the exclusions there, beside what somebody else wrote; whether anything changed. */
export async function exclude(worktree: string): Promise<boolean> {
  const path = await excludeFile(worktree)
  if (!path) return false
  // Read and written without a pause between: the worktrees of a repository share it.
  const text = textOf(path) ?? ""
  const kept: string[] = []
  let inside = false
  for (const line of lines(text)) {
    if (line === BEGIN) inside = true
    else if (line === END && inside) inside = false
    else if (!inside) kept.push(line)
  }
  const above = trimEnd(kept.join("\n"), "\n")
  const written = above ? `${above}\n\n${BLOCK}` : BLOCK
  if (written === text) return false
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, written)
  return true
}

/**
 * A `CLAUDE.md` that imports `AGENTS.md`, where the repository has only the latter; whether
 * it was put there. One nobody tracks is ours, or what a session left: written again, and
 * taken away once `AGENTS.md` is gone.
 */
async function pointToInstructions(worktree: string): Promise<boolean> {
  const tracked = await git(["ls-files", "--error-unmatch", "--", CLAUDE_FILE], worktree)
  // 1 is git saying it does not track it. Any other failure says nothing: left alone.
  if (tracked.code !== 1) return false
  const pointer = join(worktree, CLAUDE_FILE)
  if (!statSync(join(worktree, AGENTS_FILE), { throwIfNoEntry: false })?.isFile()) {
    if (textOf(pointer) === POINTER) rmSync(pointer)
    return false
  }
  // Removed first: a session may have made it a link to `AGENTS.md`, which writing would follow.
  rmSync(pointer, { force: true })
  writeFileSync(pointer, POINTER, { flag: "wx" })
  return true
}

/** The worktree made ready for a session; whether it was given a `CLAUDE.md`. */
export async function prepareAgentFiles(worktree: string): Promise<boolean> {
  await exclude(worktree)
  return pointToInstructions(worktree)
}

/** Whether that path, from the root of the repository, is a file of an agent's tools. */
export function isAgentFile(path: string): boolean {
  const said = trim(trim(path), '"')
  return EXCLUDED.some((pattern) => {
    const name = trim(pattern, "/")
    return said === name || (pattern.endsWith("/") && said.startsWith(`${name}/`))
  })
}

/** The files of an agent's tools that a commit of the branch adds, sorted. */
export async function committedAgentFiles(worktree: string, base: string): Promise<string[]> {
  for (const reference of [`origin/${base}`, base]) {
    const asked = ["log", "--diff-filter=ACR", "--name-only", "--format=", `${reference}..HEAD`]
    const listed = await git(asked, worktree)
    if (listed.ok) return [...new Set(lines(listed.out).filter(isAgentFile))].toSorted()
  }
  return []
}
