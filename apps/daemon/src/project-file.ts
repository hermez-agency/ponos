/** `.ponos.toml`, what a repository says for itself — read by `generated.py` and `guards.py`. */

import { type Parsed, parsed } from "@ponos/core/agent"

import { git } from "./git/repository.ts"

const NAME = ".ponos.toml"

/** The file's tables; none for one that does not parse, which is the same as no file. */
export function projectFile(source: string): Parsed {
  try {
    return parsed(source)
  } catch {
    return {}
  }
}

/** The file as that commit has it, "" when it has none. */
export async function projectFileAt(worktree: string, commit: string): Promise<string> {
  const shown = await git(["show", `${commit}:${NAME}`], worktree)
  return shown.ok ? shown.out : ""
}

/** The texts of a list; none for a value of another type. */
export function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter((one) => one.trim()) : []
}
