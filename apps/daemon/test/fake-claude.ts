/**
 * A `claude` of the case's own, first in its `PATH`: it reads its prompt, keeps what it was
 * started with, files its conversation where the real one does, and plays what the case says.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { Masking } from "@ponos/db"

import { runSession, type Running } from "../src/session/run.ts"
import type { Launch } from "../src/session/launch.ts"
import type { Outcome } from "../src/session/outcome.ts"
import { executable, type Machine } from "./support.ts"

export interface Play {
  /** The events it writes, in order; its last answer when it is only a text. */
  events?: readonly unknown[]
  answer?: string
  /** Do not end: wait for the signal, or for the file `go` of the machine. */
  waits?: "signal" | "go"
  /** Leave a process of its own behind, whose pid is written in `left`. */
  leaves?: boolean
  /** Files it leaves where it works, by their name. */
  writes?: Readonly<Record<string, string>>
  stderr?: string
  code?: number
  /** End itself with that signal, as a kill from outside would. */
  killed?: NodeJS.Signals
  /** Run the hooks of its settings: after its tool, and when it would stop. */
  steered?: boolean
  /** Wait for that file of the machine, for a case that lets several go one by one. */
  until?: string
  /** Commit what it wrote, under that message. */
  commits?: string
  /** The tools of `ponos-browser` it calls, in order, before its answer: what each said joins it. */
  browses?: readonly (readonly [tool: string, given: object])[]
  /** What it plays instead, by a text its conversation holds: the first that matches. */
  cases?: readonly (Play & { when: string })[]
}

export interface Seen {
  args: string[]
  prompt: string
  environment: Record<string, string>
  cwd: string
  /** The MCP servers its `--mcp-config` gave it, as they were when it started. */
  servers: Record<string, unknown>
}

const SOURCE = String.raw`
const { existsSync, mkdirSync, appendFileSync, readFileSync, writeFileSync } = require("node:fs")
const { spawn, execSync, spawnSync } = require("node:child_process")
const { join } = require("node:path")
const root = ROOT
const args = process.argv.slice(2)
if (args[0] === "auth") {
  console.log(JSON.stringify({ loggedIn: true }))
  process.exit(0)
}
const prompt = readFileSync(0, "utf8")
const after = (name) => args.includes(name) ? args[args.indexOf(name) + 1] : ""
const given = after("--mcp-config")
const servers = given && existsSync(given) ? JSON.parse(readFileSync(given, "utf8")).mcpServers : {}
appendFileSync(join(root, "seen.jsonl"), JSON.stringify({ args, prompt, environment: process.env, cwd: process.cwd(), servers }) + "\n")
const session = after("--session-id") || after("--resume")
const folder = join(process.env.HOME, ".claude", "projects", process.cwd().replace(/[/.]/g, "-"))
const file = join(folder, session + ".jsonl")
const emit = (event) => process.stdout.write(JSON.stringify(event) + "\n")
const text = (said) => emit({ type: "assistant", message: { content: [{ type: "text", text: said }] } })
const hook = (name) => {
  const { command } = JSON.parse(after("--settings")).hooks[name][0].hooks[0]
  const said = execSync(command, { input: "{}", encoding: "utf8" })
  return said ? JSON.parse(said) : null
}
// A case that failed takes its machine away: whoever still waits on it goes too.
const until = (path) => {
  while (!existsSync(join(root, path))) {
    if (!existsSync(root)) process.exit(1)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
  }
}

if (after("--resume") && !args.includes("--session-id") && !existsSync(file)) {
  console.error("No conversation found with session ID: " + session)
  process.exit(1)
}
const said = (existsSync(file) ? readFileSync(file, "utf8") : "") + prompt
const played = JSON.parse(readFileSync(join(root, "play.json"), "utf8"))
const play = (played.cases ?? []).find(({ when }) => said.includes(when)) ?? played
mkdirSync(folder, { recursive: true })
appendFileSync(file, JSON.stringify({ prompt }) + "\n")
for (const event of play.events ?? []) emit(event)
if (play.leaves) {
  const left = spawn("sleep", ["300"], { stdio: "ignore" })
  left.unref()
  writeFileSync(join(root, "left"), String(left.pid))
}
writeFileSync(join(root, "ready"), "")
if (play.until) until(play.until)
for (const [name, text] of Object.entries(play.writes ?? {})) writeFileSync(name, text)
if (play.commits) {
  execSync("git add -A", { stdio: "ignore" })
  execSync("git commit -q -F -", { input: play.commits, stdio: ["pipe", "ignore", "ignore"] })
}
let browsed = ""
if (play.browses) {
  const { mcpServers } = JSON.parse(readFileSync(after("--mcp-config"), "utf8"))
  const { command, args, env } = mcpServers["ponos-browser"]
  const input = play.browses.map(([name, given], at) =>
    JSON.stringify({ jsonrpc: "2.0", id: at, method: "tools/call", params: { name, arguments: given } }) + "\n").join("")
  const { stdout } = spawnSync(command, args, { input, encoding: "utf8", env: { ...process.env, ...env } })
  const answers = stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line).result.content[0])
  browsed = answers.map((one, at) => play.browses[at][0] + ": " + (one.text ?? "[image]") + "\n\n").join("")
}
if (play.stderr) process.stderr.write(play.stderr)
if (play.waits === "signal") setInterval(() => {}, 1000)
else {
  if (play.waits === "go") until("go")
  if (play.steered) {
    text("after the tool: " + JSON.stringify(hook("PostToolUse")))
    for (let stopped = hook("Stop"); stopped; stopped = hook("Stop")) text("kept going: " + JSON.stringify(stopped))
  }
  if (play.answer !== undefined) {
    text(browsed + play.answer)
    emit({ type: "result", subtype: "success", result: browsed + play.answer, session_id: session, num_turns: 3, total_cost_usd: 0.25 })
  }
  if (play.killed) process.kill(process.pid, play.killed)
  process.exitCode = play.code ?? 0
}
`

export interface FakeClaude {
  play: (next: Play) => void
  seen: () => Seen[]
}

export function fakeClaude(on: Machine, first: Play = { answer: "RESULT: ok — done" }): FakeClaude {
  const play = (next: Play) => writeFileSync(join(on.root, "play.json"), JSON.stringify(next))
  play(first)
  executable(join(on.bin, "claude"), `#!${process.execPath}\n${SOURCE.replace("ROOT", () => JSON.stringify(on.root))}`)
  const log = join(on.root, "seen.jsonl")
  const seen = () =>
    (existsSync(log) ? readFileSync(log, "utf8") : "")
      .split("\n")
      // What follows the last line break is empty, or a line a session is still writing.
      .slice(0, -1)
      .map((line): Seen => JSON.parse(line))
  return { play, seen }
}

/** What a session of this machine is masked with. */
export function masking(...secrets: string[]): Masking {
  const held = new Masking({ stamp: () => null, values: () => [] })
  for (const secret of secrets) held.remember(secret)
  return held
}

export const SESSION = "0486a9fd-44f6-4fff-9dee-9e58bc4062ba"

export function start(on: Machine, asked: Partial<Launch> = {}, running: Running = {}): Promise<Outcome> {
  const launch = { prompt: "work", cwd: on.root, log: join(on.root, "logs", "run.jsonl"), session: SESSION, timeoutMinutes: 1 }
  return runSession({ ...launch, masking: masking(), ...asked }, running)
}

/** Until that is so; a case that waits in vain fails. */
export async function until(is: () => boolean, within = 20_000): Promise<void> {
  for (const end = Date.now() + within; !is(); ) {
    if (Date.now() > end) throw new Error(`waited in vain: ${is}`)
    await new Promise((next) => setTimeout(next, 20))
  }
}

export const isThere = (on: Machine, name: string): boolean => existsSync(join(on.root, name))
