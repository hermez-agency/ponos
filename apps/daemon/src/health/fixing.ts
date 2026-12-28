/**
 * The fixes a check offers, made once confirmed — `health/fixing.py`. Apart from the checks
 * because a fix writes, to somebody's clone or to their state directory, where a check only
 * reads.
 */

import { basename, dirname, join } from "node:path"

import { Invalid } from "@ponos/core"
import { spareProvider } from "@ponos/core/agent"
import { EVERY, NotFound, openToOthers, tighten } from "@ponos/db"

import { defaultBranch, git } from "../git/repository.ts"
import { end, processes, worktrees } from "../leftovers.ts"
import { checkAnthropicKey, checkOpenrouterKey, PROVIDER_NAMES } from "../provider.ts"
import { declaredProjects } from "./board.ts"
import { firstLineOf, type HealthDesk, PROBE_TIMEOUT } from "./check.ts"
import { sparedWorktrees } from "./installation.ts"
import { LIVE_CHECKOUTS } from "./machine.ts"

/**
 * Close what is in the state directory to other accounts: how many entries, how many refused.
 *
 * Only modes change, and only the bits of the group and of others: a script keeps its owner's
 * `x`, a link is left alone, nothing is removed. The checkouts of live tickets are closed by
 * their folder and not walked: a container running on one under another account would lose its
 * files. Those set aside are, as nothing runs there.
 */
export function tightenState(state: string): { tightened: number; refused: number } {
  const loose = openToOthers(state, LIVE_CHECKOUTS)
  const tightened = loose.filter(tighten).length
  return { tightened, refused: loose.length - tightened }
}

type Asked = Pick<
  HealthDesk,
  "board" | "claimed" | "config" | "configure" | "http" | "ledger" | "live" | "login" | "resolver" | "state" | "vault"
>

/** What is asked of a fix; `by` signs what it writes in the vault's journal. */
export interface FixAsked {
  action: string
  target?: string
  confirmed: boolean
  by?: string
}

/**
 * Make one of the fixes a check offered, and say what was done. Refused without `confirmed`:
 * the console asks first, but this does not rely on it.
 */
export async function makeFix(desk: Asked, { action, by = "", confirmed, target = "" }: FixAsked): Promise<string> {
  if (!confirmed) throw new Invalid("a fix is made only once it is confirmed")
  switch (action) {
    case "state_private":
      return `${tightenState(desk.state).tightened} entries tightened`
    case "stray_processes":
      return stopStray(desk, target)
    case "project_branch":
      return askBranch(desk, target)
    case "vault_every_project":
      return grantEverywhere(desk, target, by)
    case "use_provider":
      return runOnSpare(desk, target)
    default:
      throw new Invalid(`unknown fix: ${action}`)
  }
}

async function stopStray(desk: Asked, name: string): Promise<string> {
  const worktree = join(worktrees(), name)
  // Asked again: the ticket may have been taken up since the band was drawn.
  if (!name || basename(worktree) !== name || dirname(worktree) !== worktrees() || sparedWorktrees(desk).has(worktree)) {
    throw new NotFound("that worktree is not one left behind")
  }
  const found = processes(worktree).map(({ pid }) => pid)
  await end(found)
  return `${found.length} process(es) stopped`
}

async function askBranch({ ledger, resolver }: Asked, id: string): Promise<string> {
  const project = declaredProjects(ledger).find((one) => one.id === id)
  if (!project) throw new NotFound("that project is not on the board")
  const path = await resolver.locate({ path: project.path, github: project.repository, page: id })
  if (!path) throw new NotFound("that project has no local copy")
  const { err, ok, out } = await git(["remote", "set-head", "origin", "--auto"], path, { timeout: PROBE_TIMEOUT })
  if (!ok) throw new Invalid(firstLineOf(err || out) || "git remote set-head failed")
  return defaultBranch(path)
}

function grantEverywhere({ vault }: Asked, target: string, by: string): string {
  const asked = new Set(target.split(","))
  // Asked again: an entry given projects since the band was drawn keeps them.
  const alone = vault.entries().filter(({ name, projects }) => projects.length === 0 && asked.has(name))
  for (const { name } of alone) vault.change(name, { projects: [EVERY] }, by)
  return `${alone.length} entr${alone.length === 1 ? "y" : "ies"} given to every project`
}

async function runOnSpare(desk: Asked, target: string): Promise<string> {
  const { config, http } = desk
  const spare = spareProvider(config)
  // Asked again: signed in since the band was drawn, the subscription stays.
  if (!spare || target !== spare || (await desk.login()).ok) {
    throw new NotFound("Claude Code answers the sessions: there is nothing to change")
  }
  const { claude, openrouter } = config
  const { ok, said } =
    spare === "openrouter"
      ? await checkOpenrouterKey(http, openrouter.key, openrouter.base_url)
      : await checkAnthropicKey(http, claude.api_key)
  if (!ok) throw new Invalid(said)
  desk.configure([{ table: "claude", key: "provider", value: spare }])
  return `the sessions run on ${PROVIDER_NAMES[spare]}`
}
