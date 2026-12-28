/**
 * The boards of the scripts that show one thing only: what a session's guards refused beside the
 * vault, tickets handed back, or a great many cards. What they say is the script's own.
 */

import { randomBytes, randomUUID } from "node:crypto"

import { describeEvent } from "@ponos/core"
import { configDir, installation } from "@ponos/core/agent"
import { installedKeyring, ProjectSettings, Run, setResult, stamp, stateDir, updateTicket, Vault } from "@ponos/db"

import type { Seed } from "../e2e/workbench.ts"

const drawn = (): string => randomUUID().replaceAll("-", "")
const project = (seed: Seed, name: string, repository = ""): string =>
  seed.ledger.pages.create("projects", name, repository ? { Repository: repository } : {})

type Refusal = [tool: string, detail: string, reason: string]
type Entry = [name: string, kind: string, projects: string[], description: string, expires: string, url: string]
interface Guarded {
  project: string
  other: string
  tickets: [title: string, refusals: Refusal[]][]
  vault: Entry[]
}

/** A project whose guards refused things, and the vault: each value drawn at random, sealed and never shown. */
export function writeGuarded(seed: Seed, given: Guarded): { project: string } {
  const { board } = seed
  const guarded = project(seed, given.project, "acme/landing")
  project(seed, given.other)
  for (const [title, refusals] of given.tickets) {
    const id = drawn()
    seed.write("tickets", { id, title, statut: "review", Project: [guarded], Type: "Code" })
    const run = Run.start(board, { ticket: id, title, kind: "code", project: given.project }, { describe: describeEvent })
    for (const [tool, detail, reason] of refusals) run.note({ label: "Guard", detail: `${tool} ${detail} — ${reason}`, said: false })
    run.end("success")
  }
  new ProjectSettings(board).setVault(guarded, given.project, { NPM_TOKEN: "ponos:NPM_TOKEN" })
  const machine = installation()
  const { environment } = machine
  const vault = new Vault({ state: stateDir(), config: configDir(machine), environment, keyring: installedKeyring(environment) })
  for (const [name, kind, projects, description, expires, url] of given.vault) {
    const secret = randomBytes(18).toString("base64url")
    const values = kind === "login" ? { user: "ops@acme.example", password: secret } : { value: secret }
    vault.create({ name, kind, values, projects, description, expires, url })
  }
  return { project: guarded }
}

interface HandedBack {
  project: [name: string, repository: string]
  title: string
  type: string
  subtype?: string
  status: string
  mission: string
  result: string
  journal: string
  cost: number
  minutes: number
  pull?: string
}

/** Tickets as a pass leaves them: the result, the journal, the cost, the status each ends in. Their ids, by the same keys. */
export function writeHandedBack(seed: Seed, given: Readonly<Record<string, HandedBack>>): Record<string, string> {
  const projects = new Map<string, string>()
  return Object.fromEntries(
    Object.entries(given).map(([key, ticket], number) => {
      const [name, repository] = ticket.project
      const of = projects.get(name) ?? project(seed, name, repository)
      projects.set(name, of)
      const id = drawn()
      const created = stamp(new Date(Date.now() - (2 + number) * 3_600_000))
      const subtype = ticket.subtype && { "Sous-type": ticket.subtype }
      const columns = { statut: "progress", Project: [of], Type: ticket.type, Priorité: 50, ...subtype }
      seed.write("tickets", { id, title: ticket.title, created, ...columns }, ticket.mission)
      setResult(seed.board, id, ticket.result)
      const { status, journal, cost, minutes, pull = "" } = ticket
      updateTicket(seed.board, id, { status, journal, cost, duration: minutes, model: "sonnet", pull_request: pull })
      return [key, id]
    }),
  )
}

/** One ticket per status given, over six projects, each last edited an hour before the one before it. The projects. */
export function writeMany(seed: Seed, statuses: readonly string[]): string[] {
  const projects = Array.from({ length: 6 }, (_, number) => project(seed, `Projet ${number}`, `user/repo-${number}`))
  for (const [number, statut] of statuses.entries()) {
    const page = { id: drawn(), title: `Ticket numéro ${number}`, edited: stamp(new Date(Date.now() - number * 3_600_000)) }
    seed.write("tickets", { ...page, statut, Project: [projects[number % 6] ?? ""] }, "Un ticket de mesure.")
  }
  return projects
}
