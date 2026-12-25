/**
 * The whole of a runner on a machine of the case's own — the `machine` of `tests/functional.py`:
 * its board, a repository and its remote, a `claude` that plays, a GitHub in a file.
 */

import { spawn } from "node:child_process"
import { createWriteStream, existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { type Config, configDir, installation } from "@ponos/core/agent"
import { ConfigFile, getTicket, installedKeyring, type TicketRecord, type TicketValues, Vault } from "@ponos/db"
import { onTestFinished } from "vitest"

import type { Outward, Shown, Usage } from "../src/reports/desk.ts"
import { Runner, type RunnerOptions } from "../src/runner.ts"
import { type Ending, Scheduler, Signals } from "../src/scheduler.ts"
import { hub, type Hub } from "./delivery-support.ts"
import { fakeClaude, type Play } from "./fake-claude.ts"
import { board, machine, newTicket, repository, write } from "./support.ts"

/** Quick, and with nothing the case did not ask for: no review, no CI, no pause before a second try. */
const RUNNER = {
  interval_seconds: 1,
  self_review: false,
  local_ci: false,
  wait_for_credits: false,
}

export interface BenchOptions extends Pick<RunnerOptions, "usage" | "login" | "reachable" | "resources" | "dryRun"> {
  play?: Play
  /** Settings of the runner, over the file's: those no file says too. */
  runner?: Partial<Config["runner"]>
  /** The rest of the file, as it is written. */
  text?: string
  files?: Record<string, string>
  github?: Partial<Hub>
}

export function bench({ files, github, play, runner = {}, text = "", ...given }: BenchOptions = {}) {
  const on = machine()
  const { clone, remote } = repository(on, files)
  const gh = hub(on, github)
  const claude = fakeClaude(on, play)
  const keys = Object.entries({ workspace_root: on.root, ...RUNNER }).map(([key, value]) => `${key} = ${JSON.stringify(value)}`)
  const configure = (more: string) => write(join(on.root, "config", "ponos"), { "config.toml": more })
  configure(`[runner]\n${keys.join("\n")}\n${text}`)

  const held = board(on)
  const here = installation()
  const { environment } = here
  const vault = new Vault({ state: on.state, config: configDir(here), environment, keyring: installedKeyring(environment) })
  const read = new ConfigFile(vault, here)
  const file = {
    keptSecrets: () => read.keptSecrets(),
    load: () => {
      const config = read.load()
      return { ...config, runner: { ...config.runner, relaunch_delay_seconds: 0, ...runner } }
    },
  }
  const told = { said: [] as string[], shown: [] as Shown[], sent: [] as string[] }
  const outward: Outward = {
    ring: () => {},
    screen: (shown) => void told.shown.push(shown),
    send: (message) => Promise.resolve(told.sent.push(message)),
    channels: () => [],
    settled: () => Promise.resolve(),
  }
  const usage: Usage = { used: () => Promise.resolve({ percent: 0, resetsAt: 0 }), read: () => Promise.resolve(null), lastRead: () => 0, tokenExpired: () => false }
  const make = () =>
    new Runner({
      board: held,
      state: on.state,
      vault,
      file,
      machine: here,
      outward,
      usage,
      login: () => Promise.resolve({ ok: true, said: "", endsAt: 0, answered: true }),
      reachable: () => Promise.resolve(true),
      resources: { shortOfMemory: () => null, overloaded: () => null, shortOfDisk: () => null },
      say: (message) => void told.said.push(message),
      ...given,
    })
  const run = make()
  const site = run.ledger.create("projects", "Site")
  run.settings.setPath(site, "Site", clone)

  const ticket = (title: string, values: TicketValues & { id?: string; created_at?: string } = {}): TicketRecord =>
    newTicket(held, title, { status: "ready", kind: "code", subtype: "improvement", project: site, mission: `Do it: ${title}.`, model: "sonnet", ...values })
  const now = ({ id }: Pick<TicketRecord, "id">): TicketRecord => {
    const found = getTicket(held, id)
    if (!found) throw new Error(`no ticket ${id}`)
    return found
  }
  /** What a person changes on the board: over what it says now, not over what the case remembers. */
  const set = (one: Pick<TicketRecord, "id">, values: TicketValues) => run.set(now(one), values)
  const comments = ({ id }: TicketRecord): string => run.ledger.comments(id).map(({ text: said }) => said).join("\n---\n")
  /** Let the sessions that wait for that file go on. */
  const go = (name = "go") => writeFileSync(join(on.root, name), "")
  return { ...told, on, clone, remote, gh, claude, board: held, vault, run, make, site, ticket, now, set, comments, go, configure }
}

export type Bench = ReturnType<typeof bench>

export const pulls = ({ gh }: Pick<Bench, "gh">) => Object.values(gh.read().pulls)
/** How many times `claude` was started. */
export const sessions = ({ claude }: Pick<Bench, "claude">): number => claude.seen().length

/** The loop, in this process, stopped with its case: what it was asked is what it ends on. */
export function serving({ run }: Pick<Bench, "run">) {
  const signals = new Signals()
  const scheduler = new Scheduler(run, signals)
  const ended: Promise<Ending> = scheduler.serve()
  const stop = () => {
    signals.end("stop")
    return ended
  }
  onTestFinished(async () => {
    await stop()
  })
  return { signals, scheduler, ended, stop }
}

/** The daemon as it is really started: a process, which a case can kill. */
export function daemonProcess({ on }: Bench) {
  const log = join(on.root, "daemon.log")
  const child = spawn(process.execPath, [join(import.meta.dirname, "../src/main.ts")], {
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  })
  const written = createWriteStream(log, { flags: "a" })
  child.stdout.pipe(written, { end: false })
  child.stderr.pipe(written, { end: false })
  const gone = new Promise<number | null>((over) => child.once("exit", (code) => over(code)))
  const kill = (signal: NodeJS.Signals) => {
    child.kill(signal)
    return gone
  }
  onTestFinished(async () => {
    if (child.exitCode === null && child.signalCode === null) await kill("SIGKILL")
  })
  return { pid: child.pid ?? 0, gone, kill, log: () => (existsSync(log) ? readFileSync(log, "utf8") : "") }
}

/** An answer that ends well, with a result: what most sessions of a case say. */
export const DONE = "<result>\nIt is done.\n</result>\n\nRESULT: ok — done as asked"
/** A session that changes a file and commits it. */
export const coded = (name = "new.txt", text = "ours\n"): Play => ({ writes: { [name]: text }, commits: `Add ${name}`, answer: DONE })
