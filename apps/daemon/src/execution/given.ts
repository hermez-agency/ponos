/** What a ticket's session is started with: its secrets, its guards, its access to GitHub — `execution.py`. */

import { firstLine } from "@ponos/core"
import { isDatabaseFailure, readSecretsOf, type Run } from "@ponos/db"

import { describe } from "../computer.ts"
import { desktopActions, givesDesktop, heldDesktop, writeDesktopServer } from "../desktop.ts"
import { blocks, isActive, RULES, rulesFor, writeRules } from "../guards.ts"
import { ownerOf, remoteUrl } from "../git/repository.ts"
import { log as journal } from "../log.ts"
import type { Browsing, ExecutionDesk, RunningJob } from "./desk.ts"
import { hostVariables } from "./diagnosis.ts"

/** `run-….jsonl` with another ending: what goes beside a session's log. */
export function beside(log: string, ending: string): string {
  return `${log.replace(/\.jsonl$/, "")}${ending}`
}

/**
 * The values its project's sessions are given. A vault that does not open costs the ticket
 * its secrets and nothing else: its session says what it lacks better than this can.
 */
export function secretsFor(desk: ExecutionDesk, job: RunningJob): Record<string, string> {
  const { config, dryRun, masking, providers, say, settings, vault } = desk
  if (dryRun) return {}
  const project = job.project.name
  const kept = opened(desk, "the vault of Ponos cannot be read", {}, () => desk.granted(project))
  // What opens the hosts its project declares for its diagnostics, and for them alone.
  const hosts = job.kind === "diagnostic" ? [...hostVariables(desk, job).values()].flat() : []
  const declared = Object.fromEntries(hosts.map((variable) => [variable, `ponos:${variable}`]))
  const granted = { ...declared, ...kept, ...settings.vault(job.project.page_id) }
  if (Object.keys(granted).length === 0) return {}
  const { values, missing } = readSecretsOf(granted, config.vault.provider, providers, (value) => masking.remember(value))
  const names = Object.keys(values)
  if (names.length > 0) say(`    · secrets: ${names.toSorted().join(", ")}`)
  for (const one of missing) say(`    ! secret not read: ${one}`)
  const ours = names.filter((name) => granted[name]?.startsWith("ponos:"))
  if (ours.length > 0) opened(desk, "the vault's journal", undefined, () => vault.used(ours, job.ticket.id, project))
  const addresses = opened(desk, "the vault's addresses", {}, () => vault.addresses(project))
  // A key of the project by the same name is its own choice.
  const places = Object.fromEntries(Object.entries(addresses).filter(([name]) => !(name in granted)))
  job.addresses = Object.keys(places).toSorted()
  return { ...places, ...values }
}

/** What the vault answers, or `otherwise` and the reason said. */
export function opened<T>({ say }: ExecutionDesk, what: string, otherwise: T, read: () => T): T {
  try {
    return read()
  } catch (error) {
    if (!(error instanceof Error)) throw error
    say(`    ! ${what}: ${firstLine(error)}`)
    return otherwise
  }
}

/** The token of the App installed on its repository's owner, when there is one. */
export async function githubFor(desk: ExecutionDesk, { project, workdir }: RunningJob): Promise<Record<string, string>> {
  if (!project.path || desk.dryRun) return {}
  const owner = ownerOf(await remoteUrl(workdir))
  return owner ? desk.githubEnvironment(owner) : {}
}

const drives = ({ config, dryRun }: ExecutionDesk): boolean => !dryRun && givesDesktop(config.computer, { ticket: true })

/** The rules its session's calls are held against, written; "" when it has none. */
export async function guardFor(desk: ExecutionDesk, job: RunningJob, log: string): Promise<string> {
  const { config, say } = desk
  const driving = drives(desk)
  // Nothing to keep from it: it has no repository, and may deliver.
  if (!job.project.path && job.delivers && !driving) return ""
  try {
    const found = job.project.path ? await rulesFor(config.guards, job.workdir, job.base) : RULES
    const { background, foreground } = config.computer
    const rules = { ...found, deliver: job.delivers, ...(driving && { computer: true, background, foreground }) }
    if (!isActive(rules)) return ""
    const path = beside(log, ".guards.json")
    writeRules(path, rules)
    return path
  } catch (error) {
    if (!(error instanceof Error && "code" in error)) throw error
    say(`    ! the guards of this ticket could not be written: ${error.message}`)
    return ""
  }
}

/** What the guards refused and what was done on the desktop, told in the ticket's run. */
export function tellGuard({ say }: ExecutionDesk, guard: string, run: Pick<Run, "note">): void {
  if (!guard) return
  for (const action of desktopActions(guard)) {
    say(`    🖥 computer: ${describe(action)}`)
    run.note({ label: "Computer", detail: describe(action), said: false })
  }
  for (const { detail, reason, tool } of blocks(guard)) {
    const told = `${tool} ${detail} — ${reason}`.trim()
    say(`    ⛔ guard: ${told}`)
    run.note({ label: "Guard", detail: told, said: false })
  }
}

/** The browser and the desktop its session drives, in one file of servers. */
export function serversFor(desk: ExecutionDesk, job: RunningJob, log: string): Browsing {
  const given = desk.browsing(job, log)
  if (!drives(desk)) return given
  const { computer } = desk.config
  return {
    ...given,
    told: [given.told, heldDesktop(computer)].filter(Boolean).join("\n\n"),
    mcpConfig: writeDesktopServer(beside(log, ".mcp.json"), computer, given.mcpConfig),
  }
}

/** What the board alone can refuse, written in the log and nowhere else: a ticket does not fail for it. */
export function spared<T>(what: string, otherwise: T, work: () => T): T {
  try {
    return work()
  } catch (error) {
    if (!(error instanceof Error && (isDatabaseFailure(error) || "code" in error))) throw error
    journal.warning(`${what}: ${error.message}`)
    return otherwise
  }
}
