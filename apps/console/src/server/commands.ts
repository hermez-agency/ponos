/**
 * `ponos <verb>`, run for the browser and said back to it line by line — the `Commands` of
 * `web/console.py`.
 *
 * The verbs are written down one by one rather than read off the command: derived, every verb
 * it gains would be something a browser can start, those that start sessions, rewrite the
 * installation or delete worktrees among them. What is here reads, or says something, and is
 * done in seconds.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process"
import { once } from "node:events"
import { constants, homedir } from "node:os"
import { createInterface } from "node:readline"
import type { Readable } from "node:stream"
import { setTimeout as sleep } from "node:timers/promises"

import { Invalid } from "@ponos/core"
import { type Installation, program } from "@ponos/core/agent"

import { Refusal } from "./answers.ts"
import type { Hub } from "./hub.ts"

export const OFFERED: readonly string[] = [
  "chat",
  "chats",
  "diagnose",
  "doctor",
  "history",
  "list",
  "logs",
  "notify",
  "projects",
  "schedules",
  "status",
]

/** What the console will not run, and why: a refusal that explains itself does not read as a typo. */
const REFUSED: Readonly<Record<string, string>> = {
  config: "opens an editor on the server — the Settings tab is that file, in this page",
  open: "opens a terminal on the server's desktop, which is not where you are",
  service:
    "starts and stops the console you are typing in — do it from a terminal; `status` says how the units stand",
  run:
    "starts Claude sessions that outlive a command typed here — make the ticket " +
    "ready and the timer runs it, or type `ponos run` in a terminal",
  update:
    "replaces the code this console is running — the version at the top right " +
    "offers it when there is one, or type it in a terminal",
  clean: "deletes worktrees a session may be standing in — do it from a terminal",
  mcp: "draws and takes back the MCP server's keys — do it from a terminal",
  machine: "draws the Machine page's second factor, shown once — do it from a terminal",
  vault: "keeps and removes the sessions' keys — Context → Vault, or a terminal",
  export: "writes an archive on the server — Settings → Export & import downloads it",
  import: "rewrites what this Ponos holds — Settings → Export & import, or a terminal",
}

/** In seconds: how long a command has, and how long it is given to leave. */
const TIMEOUT = 180
const LEAVING = 5

/** The words of a line, quoted as a shell quotes them: no shell reads it, and a `;` is a letter. */
export function wordsOf(line: string): string[] {
  const words: string[] = []
  let word: string | null = null
  let quote = ""
  for (let at = 0; at < line.length; at += 1) {
    const one = line.charAt(at)
    if (one === "\\" && quote !== "'") {
      at += 1
      if (at >= line.length) throw new Invalid("unbalanced quotes: No escaped character")
      const next = line.charAt(at)
      // Between double quotes, only what would mean something there is escaped.
      word = `${word ?? ""}${quote && !['"', "\\"].includes(next) ? "\\" : ""}${next}`
    } else if (quote) {
      if (one === quote) quote = ""
      else word += one
    } else if (one === '"' || one === "'") {
      quote = one
      word ??= ""
    } else if (/\s/.test(one)) {
      if (word !== null) words.push(word)
      word = null
    } else {
      word = `${word ?? ""}${one}`
    }
  }
  if (quote) throw new Invalid("unbalanced quotes: No closing quotation")
  return word === null ? words : [...words, word]
}

/** The arguments a typed line means, or why it is refused. */
export function commandOf(line: string): string[] {
  const [first = "", ...rest] = wordsOf(line.trim())
  const verb = first.replace(/^>+/, "").trim()
  if (!verb) throw new Invalid("no command")
  if (Object.hasOwn(REFUSED, verb)) throw new Invalid(`${verb} ${REFUSED[verb]}`)
  if (!OFFERED.includes(verb)) throw new Invalid(`unknown command “${verb}” — try one of: ${OFFERED.join(", ")}`)
  // Followed, a log never ends; and the page has a panel that follows it.
  return [verb, ...(verb === "logs" ? rest.filter((word) => !["-f", "--follow"].includes(word)) : rest)]
}

export class Commands {
  readonly #hub: Hub
  readonly #machine: Installation
  #busy = false

  constructor(hub: Hub, machine: Installation) {
    this.#hub = hub
    this.#machine = machine
  }

  get busy(): boolean {
    return this.#busy
  }

  /** Start what was typed, one at a time: what it says follows as `command` events. */
  start(line: string): { argv: string[] } {
    const argv = commandOf(line)
    if (this.#busy) throw new Refusal(409, "a command is already running")
    this.#busy = true
    this.#hub.publish("command", { stage: "started", argv })
    void this.run([process.execPath, program(), ...argv])
    return { argv }
  }

  #say(text: string): void {
    this.#hub.publish("command", { stage: "line", text })
  }

  /** Run it to its end, or to the end of its time. */
  async run([command = "", ...args]: readonly string[], timeout = TIMEOUT): Promise<void> {
    let code = -1
    try {
      const child = spawn(command, args, {
        cwd: homedir(),
        env: { ...this.#machine.environment, NO_COLOR: "1" },
        stdio: ["ignore", "pipe", "pipe"],
        // A group of its own: what it started has to go with it.
        detached: true,
      })
      code = await this.#followed(child, timeout)
    } catch (error) {
      this.#say(`could not start: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      this.#busy = false
      this.#hub.publish("command", { stage: "ended", code })
    }
  }

  async #followed(child: ChildProcessByStdio<null, Readable, Readable>, timeout: number): Promise<number> {
    const read = [child.stdout, child.stderr].map((input) => {
      const lines = createInterface({ input })
      lines.on("line", (line) => this.#say(line))
      return once(lines, "close")
    })
    let expired = false
    const late = setTimeout(() => {
      expired = true
      void halted(child.pid)
    }, timeout * 1000)
    try {
      const [code, signal] = (await once(child, "exit")) as [number | null, NodeJS.Signals | null]
      await Promise.all(read)
      if (expired) this.#say(`stopped after ${timeout}s — too long for here`)
      return code ?? (signal ? -constants.signals[signal] : -1)
    } finally {
      clearTimeout(late)
    }
  }
}

/** End a command's whole group: asked first, then made to. */
async function halted(pid: number | undefined): Promise<void> {
  if (!pid) return
  for (const signal of ["SIGTERM", "SIGKILL"] as const) {
    try {
      process.kill(-pid, signal)
    } catch {
      // Gone already.
      return
    }
    if (signal === "SIGTERM") await sleep(LEAVING * 1000)
  }
}
