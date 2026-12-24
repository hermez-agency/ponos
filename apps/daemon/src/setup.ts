/**
 * The project's preparation of a fresh worktree, before its session starts —
 * `worktree_setup.py`.
 *
 * A worktree cut a minute ago has no `node_modules` and no `.venv`, and every session began
 * by guessing what to install, at its own expense. The project says it once: in its settings
 * first, else in the `.ponos/setup.sh` its repository carries. A failure stops the ticket
 * before a session is paid for. A reused worktree is prepared again: its lockfile may have
 * changed since.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { trim } from "@ponos/core"

import { type Plan, type Ran, runCommand } from "./command.ts"

/** Where a repository carries its own preparation. */
export const SCRIPT = ".ponos/setup.sh"

const TAIL = { lines: 40, characters: 4_000 }

export type SetupPlan = Plan<"project" | "repository">

/** What prepares that worktree; null when nobody said. */
export function planSetup(declared: string, workdir: string): SetupPlan | null {
  const command = trim(declared)
  if (command) return { argv: ["sh", "-c", command], shown: command, source: "project" }
  return isWritten(join(workdir, SCRIPT)) ? { argv: ["sh", SCRIPT], shown: SCRIPT, source: "repository" } : null
}

function isWritten(script: string): boolean {
  try {
    return trim(readFileSync(script, "utf8")) !== ""
  } catch {
    return false
  }
}

export function runSetup(
  plan: SetupPlan,
  { workdir, log, minutes, secrets = {} }: {
    workdir: string
    log: string
    minutes: number
    secrets?: Readonly<Record<string, string>>
  },
): Promise<Ran> {
  return runCommand(plan, {
    cwd: workdir,
    log,
    minutes,
    // `CI`: nobody is watching — no prompt, no watch mode, no colours.
    environment: { ...process.env, ...secrets, CI: "true", PONOS_SETUP: "1" },
    called: "setup",
    heading: `$ ${plan.shown}\n`,
    tail: TAIL,
  })
}
