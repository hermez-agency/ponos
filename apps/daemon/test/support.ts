import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join } from "node:path"

import { type Project, Voice } from "@ponos/core"
import { type Config, installation, load } from "@ponos/core/agent"
import { commentTicket, createTicket, type Database, getTicket, openDatabase, ProjectSettings, type TicketRecord, type TicketValues, updateTicket } from "@ponos/db"
import { onTestFinished, vi } from "vitest"

import type { Desk, Stop } from "../src/desk.ts"
import { GitHub } from "../src/github/github.ts"

/** A folder of the case's own, gone with it. */
export function folder(): string {
  // Short: a socket's path is cut at some hundred characters, and `daemon.sock` is far down in it.
  const path = mkdtempSync(join(tmpdir(), "d-"))
  onTestFinished(() => rmSync(path, { recursive: true, force: true }))
  return path
}

const TOOLS = ["git", "sh", "env", "cat", "sleep", "true", "false", "printf", "mkdir", "rm", "ls", "touch", "flock"]

export interface Machine {
  root: string
  /** Its state directory, `XDG_STATE_HOME/ponos`. */
  state: string
  /** First in the `PATH`, and alone in it. */
  bin: string
}

/**
 * A machine of the case's own: home, state, cache and a `PATH` with git and a few tools, and
 * neither `gh` nor `docker` until the case puts a fake one there. Nothing in reach can touch
 * a real remote.
 */
export function machine(): Machine {
  const root = folder()
  const bin = join(root, "bin")
  mkdirSync(bin)
  for (const tool of TOOLS) {
    const found = (process.env["PATH"] ?? "").split(delimiter).find((one) => existsSync(join(one, tool)))
    if (found) symlinkSync(join(found, tool), join(bin, tool))
  }
  const environment = {
    HOME: root,
    PATH: bin,
    XDG_STATE_HOME: join(root, "state"),
    XDG_CONFIG_HOME: join(root, "config"),
    XDG_CACHE_HOME: join(root, "cache"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
  }
  writeFileSync(environment.GIT_CONFIG_GLOBAL, "[init]\n\tdefaultBranch = main\n[user]\n\tname = T\n\temail = t@t\n")
  const inherited = Object.keys(process.env).filter((name) => /^(?:PONOS_|GIT_CONFIG_)/.test(name))
  for (const name of [...inherited, "GH_TOKEN", "GITHUB_TOKEN", "GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE"]) {
    vi.stubEnv(name, undefined)
  }
  for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value)
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  const state = join(root, "state", "ponos")
  mkdirSync(state, { recursive: true })
  return { root, state, bin }
}

export function executable(path: string, source: string): string {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, source)
  chmodSync(path, 0o755)
  return path
}

/** What a fake command answers when its arguments, joined by spaces, hold `when`. */
export interface Answer {
  when: string
  out?: string
  err?: string
  code?: number
  /** Answer this way that many times, then let the next rules speak. */
  times?: number
}

export interface Call {
  args: string[]
  token: string
}

/**
 * A command of the case's own in its `PATH`: the first rule that holds answers, and what it
 * was asked is kept. A command no rule knows fails, so that a case says all it relies on.
 */
export function fake(on: Machine, name: string, answers: Answer[]): { calls: () => Call[]; answer: (next: Answer[]) => void } {
  const [rules, log] = [join(on.root, `${name}.json`), join(on.root, `${name}.log`)]
  const answer = (next: Answer[]) => writeFileSync(rules, JSON.stringify(next))
  answer(answers)
  writeFileSync(log, "")
  executable(
    join(on.bin, name),
    `#!${process.execPath}
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs")
const args = process.argv.slice(2)
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, token: process.env.GH_TOKEN ?? "" }) + "\\n")
const rules = JSON.parse(readFileSync(${JSON.stringify(rules)}, "utf8"))
const said = args.join(" ")
const rule = rules.find((one) => said.includes(one.when) && one.times !== 0)
if (!rule) { console.error("${name}: no answer for " + said); process.exit(97) }
if (rule.times) { rule.times -= 1; writeFileSync(${JSON.stringify(rules)}, JSON.stringify(rules)) }
process.stdout.write(rule.out ?? "")
process.stderr.write(rule.err ?? "")
process.exitCode = rule.code ?? 0
`,
  )
  const calls = () =>
    readFileSync(log, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line): Call => JSON.parse(line))
  return { calls, answer }
}

export function github(options: Partial<ConstructorParameters<typeof GitHub>[0]> = {}): GitHub {
  return new GitHub({ mask: (text) => text, ...options })
}

/** git, for what a case sets up: throws when it fails. */
export function sh(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
}

export function write(root: string, files: Readonly<Record<string, string>>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
}

/** Commit those files in that checkout; the commit. */
export function commit(at: string, files: Readonly<Record<string, string>>, message = "work"): string {
  write(at, files)
  sh(at, "add", "-A")
  sh(at, "commit", "-q", "-m", message)
  return sh(at, "rev-parse", "HEAD")
}

/** A clone and its bare remote, both throwaway, one commit on `main`. */
export function repository(on: Machine, files: Readonly<Record<string, string>> = { "README.md": "one\n" }) {
  const [remote, clone] = [join(on.root, "remote.git"), join(on.root, "clone")]
  sh(on.root, "init", "-q", "--bare", "-b", "main", remote)
  sh(on.root, "clone", "-q", remote, clone)
  commit(clone, files, "first")
  sh(clone, "push", "-q", "-u", "origin", "main")
  sh(clone, "remote", "set-head", "origin", "main")
  return { remote, clone }
}

/** A commit landed on a branch of the remote by somebody else, from a checkout of their own. */
export function land(on: Machine, files: Readonly<Record<string, string>>, branch = "main", message = "landed"): string {
  const theirs = join(on.root, "theirs")
  if (!existsSync(theirs)) sh(on.root, "clone", "-q", join(on.root, "remote.git"), theirs)
  sh(theirs, "fetch", "-q", "origin")
  sh(theirs, "checkout", "-q", "-B", branch, `origin/${branch}`)
  const made = commit(theirs, files, message)
  sh(theirs, "push", "-q", "origin", branch)
  return made
}

export function board(on: Machine): Database {
  const opened = openDatabase(join(on.state, "ponos.db"))
  onTestFinished(() => opened.close())
  return opened
}

export const voice = new Voice("en")

/** The configuration a file of the case's own reads as; without one, the defaults. */
export function config(on: Machine, text = "", secrets: Record<string, string> = {}): Config {
  const path = join(on.root, "config", "ponos", "config.toml")
  write(dirname(path), { "config.toml": text })
  return load({ path, secrets, machine: installation({ HOME: on.root, PATH: on.bin }) })
}

/** What a run did to the board and said, for a case to read back. */
export interface Told {
  said: string[]
  comments: string[]
  stops: Stop[]
  announced: string[]
}

/** A run of the case's own: a real board, and a list of what was said. */
export function desk(
  on: Machine,
  { text = "", project, ...given }: Partial<Desk> & { text?: string; project?: Partial<Project> } = {},
): Desk & Told {
  const held = given.board ?? board(on)
  const told: Told = { said: [], comments: [], stops: [], announced: [] }
  const set = (ticket: TicketRecord, values: TicketValues) => {
    updateTicket(held, ticket.id, values)
    Object.assign(ticket, values)
  }
  const comment = (ticket: TicketRecord, said: string) => {
    told.comments.push(said)
    commentTicket(held, ticket.id, said)
  }
  return {
    ...told,
    board: held,
    config: config(on, text),
    settings: new ProjectSettings(held),
    voice,
    github: github(),
    dryRun: false,
    claimed: new Set(),
    say: (message) => told.said.push(message),
    set,
    comment,
    fail: (ticket, stop) => {
      told.stops.push(stop)
      set(ticket, { status: "blocked", block: stop.code })
      return { ticket: ticket.title, id: ticket.id, status: stop.blocked ? "blocked" : "failed", code: stop.code }
    },
    announce: (title) => told.announced.push(title),
    projectOf: () =>
      Promise.resolve({ name: "Clone", path: null, page_id: "", github: "", brief: "", note: "", cloned: "", ...project }),
    ...given,
  }
}

export function newTicket(on: Database, title: string, values: TicketValues = {}): TicketRecord {
  return createTicket(on, title, values)
}

/** The ticket as the board has it now. */
export function reread(on: Database, { id }: Pick<TicketRecord, "id">): TicketRecord {
  const found = getTicket(on, id)
  if (!found) throw new Error(`no ticket ${id}`)
  return found
}
