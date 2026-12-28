/**
 * What the scripts that film, photograph and measure the console stand on (`scripts/*.mjs`): a
 * board of their own, the console of this checkout serving it, and a session played on it.
 * Nothing of yours is read or written, no session runs, and nothing is paid for.
 */

import { type ChildProcess, spawn } from "node:child_process"
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { shortId } from "@ponos/core"
import { commentTicket, type Held, listTickets, logFile, openDatabase, scheduling, setResult, updateTicket } from "@ponos/db"

import { listening, openBoard, Seed, stage, startConsole } from "../e2e/workbench.ts"

interface Opening<T> {
  port: number
  token: string
  /** Its board, written once `stage` has pointed this process at it. */
  write: (seed: Seed) => T
  /** Conversations are answered, by `claude.mjs`; without it the console is alone, as `ponos service run` starts it. */
  answers?: boolean
  /** What `config.toml` says beyond the bench's own. */
  config?: string
}

export interface Opened<T> {
  base: string
  token: string
  env: NodeJS.ProcessEnv
  written: T
  server: ChildProcess
}

/** A console on a board made up, in `here`; this process's own environment is left as it was. */
export async function openStage<T>(here: string, { port, token, write, answers = false, config = "" }: Opening<T>): Promise<Opened<T>> {
  mkdirSync(here, { recursive: true })
  const mine = { ...process.env }
  try {
    stage(here, { token })
    if (config) appendFileSync(join(here, "config.toml"), config)
    // The workspace folder the health band looks for.
    mkdirSync(join(here, "home", "workspace"))
    const board = openBoard()
    const written = write(new Seed(board))
    board.close()
    process.env["PONOS_E2E_URL"] = `http://127.0.0.1:${port}`
    if (answers) {
      const claude = `#!/bin/sh\nexec "${process.execPath}" "${join(import.meta.dirname, "claude.mjs")}" "$@"\n`
      writeFileSync(join(here, "bin", "claude"), claude, { mode: 0o755 })
    }
    const env = { ...process.env }
    const server = answers
      ? spawn(process.execPath, [join(import.meta.dirname, "serve.ts"), String(port)], { env, stdio: "ignore" })
      : startConsole(port)
    await listening(port, server)
    return { base: `http://127.0.0.1:${port}`, token, env, written, server }
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name]
    Object.assign(process.env, mine)
  }
}

export interface Delivery {
  cost: number
  report: string
  pull: string
  /** « Done », in the language of the film. */
  done?: string
}

/**
 * A session, played: what a pass leaves behind it, written with the runner's own pieces. It
 * holds the scheduler's place, writes the session's log where a session writes it, in Claude
 * Code's stream-json — which the console tails into the card's live line and Ponos's face — and
 * moves the ticket. Then it asks the console to read the board again, rather than wait its poll.
 */
export class Player {
  readonly #opened: Pick<Opened<unknown>, "base" | "token">
  readonly #state: string
  readonly #board
  #held: Held | undefined
  #log = ""
  #ticket = ""

  constructor(here: string, opened: Pick<Opened<unknown>, "base" | "token">) {
    this.#opened = opened
    this.#state = join(here, "state", "ponos")
    this.#board = openDatabase(join(this.#state, "ponos.db"))
  }

  async claim(title: string): Promise<void> {
    const ticket = listTickets(this.#board).find((one) => one.title === title)
    if (!ticket) throw new Error(`no ticket is called “${title}”`)
    this.#ticket = ticket.id
    this.#held = scheduling(this.#state)
    this.#log = logFile(this.#state, shortId(ticket.id))
    this.#write({ type: "system", subtype: "init" })
    updateTicket(this.#board, ticket.id, { status: "progress" })
    await this.#refresh()
  }

  say(text: string): void {
    this.#write({ type: "assistant", message: { content: [{ type: "text", text }] } })
  }

  use([name, input]: [string, Record<string, unknown>]): void {
    this.#write({ type: "assistant", message: { content: [{ type: "tool_use", name, input }] } })
  }

  /** The session ends: its result and its cost, its pull request, its report, and the ticket In review. */
  async deliver({ cost, report, pull, done = "Done" }: Delivery): Promise<void> {
    this.#write({ type: "result", result: "Done.", total_cost_usd: cost, duration_ms: 372_000, num_turns: 27 })
    // Kept on the ticket as a run keeps them: without them its window says nothing has come back yet.
    setResult(this.#board, this.#ticket, report)
    updateTicket(this.#board, this.#ticket, { status: "review", cost, pull_request: pull })
    // What the Decide tab reads back.
    commentTicket(this.#board, this.#ticket, `✅ ${done} — 6 min, $${cost.toFixed(2)}\n${report}\n${pull}`, { author: "ponos" })
    this.#held?.release()
    await this.#refresh()
  }

  close(): void {
    this.#held?.release()
    this.#board.close()
  }

  #write(event: unknown): void {
    appendFileSync(this.#log, `${JSON.stringify(event)}\n`)
  }

  async #refresh(): Promise<void> {
    const headers = { "Content-Type": "application/json", "X-Ponos": "1", Cookie: `ponos_token=${this.#opened.token}` }
    const answer = await fetch(`${this.#opened.base}/api/refresh`, { method: "POST", headers, body: "{}" })
    if (!answer.ok) throw new Error(`the console refused to read the board again: ${answer.status}`)
  }
}
