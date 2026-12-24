/**
 * What no session may do, refused before the tool runs rather than asked for in a prompt —
 * `guards.py`.
 *
 * “Do not touch LICENSE”, “no push to main”: written in a prompt, such a rule is got around,
 * and nobody sees it until it is done. Claude Code runs a `PreToolUse` hook before each tool,
 * and does not run the tool it refuses; the agent is told why, and finds another way.
 *
 * **One rules file per session, written by the runner.** The rules of `config.toml` and those
 * of the project's `.ponos.toml` are put together once, at the start; the hook (`guards/`)
 * knows only that file. The project's are read on the base: a branch that rewrites the rules
 * is not the one to apply them. Lists add up, and `allow_git` is the project's word when it
 * has one.
 *
 * **A ticket that is no code delivers nothing to a repository** (`deliver` false): its report
 * goes in the ticket, and every push and pull request of its session is refused.
 */

import { readFileSync, rmSync } from "node:fs"
import { dirname } from "node:path"

import type { Guards } from "@ponos/core/agent"
import { privateDir, writePrivate } from "@ponos/db"

import { journalPath } from "./computer.ts"
import { entryCommand } from "./entry.ts"
import { parsed } from "./github/github.ts"
import { GIT_KEYS, isTable, listed, type Rules, RULES } from "./guards/decision.ts"
import { blocksPath } from "./guards/hook.ts"
import { projectFile, projectFileAt } from "./project-file.ts"

export { isActive, type Rules, RULES } from "./guards/decision.ts"
export { blocksPath }

/** One `[guards]` as it was written; `allow_git` null in one that does not say. */
export interface GuardsTable extends Omit<Guards, "allow_git"> {
  allow_git: readonly string[] | null
}

/** The `[guards]` of a `.ponos.toml`: a key of the wrong type is a key not said. */
export function projectGuards(file: string): GuardsTable {
  const { guards } = projectFile(file)
  const raw = isTable(guards) ? guards : {}
  const allowed = raw["allow_git"]
  const says = Array.isArray(allowed) || typeof allowed === "string"
  return {
    read_only: listed(raw["read_only"]),
    forbidden: listed(raw["forbidden"]),
    commands: listed(raw["commands"]),
    allow_git: says ? listed(allowed).filter((one) => GIT_KEYS.some((key) => key === one)) : null,
  }
}

/** The rules of a project: both lists, and its own word on which git actions pass. */
export function combined(everywhere: GuardsTable, own: GuardsTable, defaultBranch = ""): Rules {
  const allowed = own.allow_git ?? everywhere.allow_git ?? []
  const both = (key: "read_only" | "forbidden" | "commands") => [...new Set([...everywhere[key], ...own[key]])]
  return {
    ...RULES,
    read_only: both("read_only"),
    forbidden: both("forbidden"),
    commands: both("commands"),
    push_default: !allowed.includes("push_default"),
    force_push: !allowed.includes("force_push"),
    delete_branch: !allowed.includes("delete_branch"),
    default_branch: defaultBranch,
  }
}

/** The rules a ticket's session is held to: the installation's, and those its project's base declares. */
export async function rulesFor(guards: Guards, worktree: string, base: string): Promise<Rules> {
  const own = projectGuards(await projectFileAt(worktree, base))
  return combined(guards, own, base.replace(/^origin\//, "").replace(/^refs\/heads\//, ""))
}

/** Write the file the hook reads, once, before the session starts — with none of the last one's journals. */
export function writeRules(path: string, rules: Rules): void {
  privateDir(dirname(path))
  writePrivate(path, JSON.stringify(rules, null, 2))
  for (const left of [blocksPath(path), journalPath(path)]) rmSync(left, { force: true })
}

/** A tool call the hook refused. */
export interface Block {
  at: string
  tool: string
  detail: string
  reason: string
}

/** What was refused to a session, in order. */
export function blocks(rulesPath: string): Block[] {
  let lines: string[]
  try {
    lines = readFileSync(blocksPath(rulesPath), "utf8").split("\n")
  } catch {
    return []
  }
  return lines
    .map(parsed)
    .filter(isTable)
    .map((one) => {
      const said = (key: keyof Block) => String(one[key] || "")
      return { at: said("at"), tool: said("tool"), detail: said("detail"), reason: said("reason") }
    })
}

/** The shell command Claude Code runs as its hook. */
export function hookCommand(rulesPath: string): string {
  return entryCommand("guards/main", "--rules", rulesPath)
}
