/** A run that delivers, on a throwaway repository and the GitHub of `fake-gh.ts`. */

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { Agent } from "@ponos/core"
import type { Runner } from "@ponos/core/agent"
import { getTicket, type HistoryEntry, type TicketRecord, type TicketValues } from "@ponos/db"

import type { DeliveryDesk, Errand } from "../src/delivery/desk.ts"
import { MergeLine } from "../src/delivery/line.ts"
import { PATIENCE } from "../src/github/checks.ts"
import { type Job, OUTCOME, type Outcome } from "../src/session/outcome.ts"
import type { Hub, Pull } from "./fake-gh.ts"
import { changing } from "./locked.ts"
import { commit, desk as plainDesk, executable, machine, type Machine, newTicket, repository, sh, type Told } from "./support.ts"

export type { Hub } from "./fake-gh.ts"

/** That GitHub, first in the `PATH`; `change` is how a case makes time pass there. */
export function hub(on: Machine, given: Partial<Hub> = {}) {
  const file = join(on.root, "hub.json")
  const read = (): Hub => JSON.parse(readFileSync(file, "utf8"))
  const start: Hub = {
    remote: join(on.root, "remote.git"),
    pulls: {},
    checks: [],
    annotation: "",
    starts: false,
    log: "",
    offline: false,
    strict: false,
    reran: [],
    calls: [],
  }
  writeFileSync(file, JSON.stringify({ ...start, ...given }))
  const script = join(import.meta.dirname, "fake-gh.ts")
  executable(join(on.bin, "gh"), `#!/bin/sh\nexport NODE_COMPILE_CACHE="${join(import.meta.dirname, "../node_modules/.cache/fake-gh")}"\nexec "${process.execPath}" "${script}" "${file}" "$@"\n`)
  Object.assign(PATIENCE, { appear: 0, between: 0, rerun: 0 })
  const change = (work: (hub: Hub) => void) => changing(file, work)
  /** How many times `gh` was asked something that starts so. */
  const asked = (what: string) => read().calls.filter((args) => args.join(" ").startsWith(what)).length
  return { read, change, asked }
}

export interface Sent {
  errand: Errand
  body: string
  detail: string
}

/** What a session does: its outcome, once it has worked in the job's folder. */
export type Work = (job: Job, errand: Errand) => Partial<Outcome>

export interface Delivering extends DeliveryDesk, Told {
  sent: Sent[]
  told: string[]
  requeued: string[]
  profiles: Map<string, string>
}

const NOBODY: Agent = { name: "", brief: "", model: "" }

type Given = Parameters<typeof plainDesk>[1] &
  Partial<DeliveryDesk> & {
    work?: Work
    /** Settings no file says, over the defaults. */
    runner?: Partial<Runner>
    retries?: number
  }

export function deliveryDesk(on: Machine, { work = () => ({}), runner, retries, ...given }: Given = {}): Delivering {
  const base = plainDesk(on, given)
  const config = {
    ...base.config,
    runner: { ...base.config.runner, ...runner },
    review: { ...base.config.review, ...(retries === undefined ? {} : { ci_retries: retries }) },
  }
  const [sent, told, requeued] = [new Array<Sent>(), new Array<string>(), new Array<string>()]
  const profiles = new Map<string, string>()
  const back = (ticket: TicketRecord, status: string): HistoryEntry => {
    requeued.push(status)
    base.set(ticket, { status })
    return { ticket: ticket.title, id: ticket.id, status: "requeued" }
  }
  return {
    ...base,
    config,
    sent,
    told,
    requeued,
    profiles,
    line: new MergeLine(),
    agentLabel: "ponos@here",
    underReserve: () => Promise.resolve(false),
    momentOf: ({ scheduled }) => {
      const moment = new Date(scheduled)
      return Promise.resolve(scheduled && !Number.isNaN(moment.getTime()) ? moment : null)
    },
    bodyOf: ({ id }) => getTicket(base.board, id)?.mission ?? "",
    agentOf: () => NOBODY,
    discussionOf: () => [],
    kindOf: ({ kind }) => (kind === "publication" || kind === "code" ? kind : ""),
    kindName: (kind) => kind,
    sessionValue: (session) => session,
    takeProfiles: ({ id }) => {
      const holder = profiles.get("default")
      if (holder && holder !== id) return ["default"]
      profiles.set("default", id)
      return []
    },
    releaseProfiles: ({ id }) => {
      if (profiles.get("default") === id) profiles.delete("default")
    },
    runSession: async (job, errand, detail = "") => {
      sent.push({ errand, body: job.body, detail })
      return { ...OUTCOME, ok: true, session: job.session, summary: "done", ...work(job, errand) }
    },
    outOfCredit: ({ exhausted }) => exhausted,
    requeue: back,
    networkRetry: (ticket, status, { network }) => (network ? back(ticket, status) : null),
    filed: (_job, _outcome, ...rest) => rest.join("\n"),
    whyStopped: (outcome, code) => ({ code, reason: "stopped", detail: outcome.error }),
    keptCommits: () => Promise.resolve(""),
    tell: (_ticket, { verdict, body }) => told.push(`${verdict}: ${body}`),
    guarded: async (_ticket, piece) => piece(),
    ...given,
  }
}

export const PULL = "https://github.com/x/y/pull/1"
export const BRANCH = "ticket/a-change"

export interface Scene {
  /** What `main` holds, and what the branch changes of it. */
  files?: Record<string, string>
  change?: Record<string, string>
  given?: Partial<Hub>
  values?: TicketValues
  run?: Parameters<typeof deliveryDesk>[1]
}

/** A repository, a branch pushed with a pull request on it, and its ticket validated. */
export function scene({ files, change, given, values, run }: Scene = {}) {
  const on = machine()
  const { remote, clone } = repository(on, files ?? { "app.txt": "one\n", "other.txt": "one\n" })
  branchOf(clone, BRANCH, change ?? { "new.txt": "ours\n" })
  const github = hub(on, { ...given, pulls: { [PULL]: pull(BRANCH), ...given?.pulls } })
  const desk = deliveryDesk(on, { project: { name: "Site", path: clone }, ...run })
  const ticket = newTicket(desk.board, "A change", {
    status: "validated",
    mission: "Change it.",
    pull_request: PULL,
    kind: "code",
    ...values,
  })
  const landed = (file: string): string => (existsSync(remote) ? sh(remote, "show", `main:${file}`) : "")
  return { on, remote, clone, github, desk, ticket, landed }
}

export function pull(branch: string, given: Partial<Pull> = {}): Pull {
  return { state: "OPEN", branch, base: "main", title: `The change of ${branch}`, body: "Why.", comments: [], refuses: [], reviews: [], lines: [], replies: [], ...given }
}

/** A branch with one commit, pushed, and the clone back on `main`. */
export function branchOf(clone: string, branch: string, files: Record<string, string>): string {
  sh(clone, "checkout", "-q", "-B", branch, "origin/main")
  const made = commit(clone, files, `work on ${branch}`)
  sh(clone, "push", "-q", "-f", "origin", branch)
  sh(clone, "checkout", "-q", "main")
  sh(clone, "branch", "-q", "-D", branch)
  return made
}
