/**
 * A login shell on a pseudo-terminal, for one WebSocket — `start_shell` of `machine.py`.
 *
 * **Held by `script(1)`**, because Node opens no pseudo-terminal: it opens one, makes it the
 * shell's controlling terminal — what Ctrl-C and job control need — and passes both ways what
 * goes through. Every Linux Ponos runs on has it (util-linux, like the `flock(1)` of
 * `lock.ts`), where `node-pty` would be a native module to build at install time.
 *
 * The one thing it does not pass on is a size: `stty` sets it on the terminal itself, which is
 * found where Linux says which one the shell holds.
 */

import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process"
import { readFileSync, readlinkSync, statSync } from "node:fs"
import { homedir } from "node:os"

import { type Environment, which } from "@ponos/core/agent"

/** How long a shell hung up is given to leave, in milliseconds. */
const LEAVING = 2000

export interface Size {
  columns: number
  rows: number
}

const within = (count: number): number => Math.max(2, Math.min(Math.trunc(count) || 2, 1000))

const quoted = (word: string): string => `'${word.replaceAll("'", `'"'"'`)}'`

/** The person's own shell: `$SHELL`, else bash, else sh. */
export function loginShell({ PATH = "", SHELL = "" }: Environment): string {
  const own = SHELL.trim()
  return (own && which(own, PATH)) || which("bash", PATH) || "/bin/sh"
}

function isFolder(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false
}

export class Shell {
  readonly #script: ChildProcessWithoutNullStreams
  readonly #gone: Promise<void>
  /** Sizes are set one after the other: the last one asked is the one that stays. */
  #sizing: Promise<void> = Promise.resolve()

  constructor(environment: Environment, folder: string, { columns, rows }: Size) {
    const shell = loginShell(environment)
    const command = `stty rows ${within(rows)} cols ${within(columns)}; exec ${quoted(shell)} -l`
    this.#script = spawn("script", ["--quiet", "--flush", "--return", "--echo", "always", "--command", command, "/dev/null"], {
      cwd: isFolder(folder) ? folder : homedir(),
      env: { ...environment, SHELL: shell, TERM: "xterm-256color", COLORTERM: "truecolor" },
      stdio: "pipe",
      // Its own session: a signal sent to the console's group is not the shell's.
      detached: true,
    })
    this.#gone = new Promise((over) => {
      this.#script.once("close", () => over())
      this.#script.once("error", () => over())
    })
    // Written to after it left, a pipe answers with an error nobody waits for.
    this.#script.stdin.on("error", () => {})
  }

  /** Throws when it could not start. */
  async started(): Promise<void> {
    if (this.#script.pid !== undefined) return
    const [error] = await new Promise<[Error]>((failed) => this.#script.once("error", (...given) => failed(given)))
    throw error
  }

  /** What it writes, as bytes, until it is gone. */
  get output(): AsyncIterable<Buffer> {
    return this.#script.stdout
  }

  /** What the person types; resolved once the terminal has room for more. */
  type(bytes: Uint8Array): Promise<void> {
    const { stdin } = this.#script
    if (!stdin.writable || stdin.write(bytes)) return Promise.resolve()
    return Promise.race([new Promise<void>((over) => stdin.once("drain", () => over())), this.#gone])
  }

  /** The shell's own process, 0 until `script` has started it, and once it is gone. */
  #shell(): number {
    const { exitCode, pid, signalCode } = this.#script
    if (pid === undefined || exitCode !== null || signalCode !== null) return 0
    try {
      return Number(readFileSync(`/proc/${pid}/task/${pid}/children`, "utf8").trim().split(" ")[0])
    } catch {
      return 0
    }
  }

  resize({ columns, rows }: Size): void {
    this.#sizing = this.#sizing.then(async () => {
      const pid = this.#shell()
      if (!pid) return
      let terminal: string
      try {
        terminal = readlinkSync(`/proc/${pid}/fd/0`)
      } catch {
        return
      }
      if (!/^\/dev\/pts\/\d+$/.test(terminal)) return
      const size = ["-F", terminal, "rows", String(within(rows)), "cols", String(within(columns))]
      await new Promise<void>((over) => execFile("stty", size, () => over()))
    })
  }

  /** Hang up, as a closed terminal does; kill what did not listen. */
  async end(): Promise<void> {
    const pid = this.#shell()
    if (pid) tell(-pid, "SIGHUP")
    const left = await Promise.race([
      this.#gone.then(() => true),
      new Promise<boolean>((late) => setTimeout(() => late(false), LEAVING).unref()),
    ])
    if (left) return
    if (pid) tell(-pid, "SIGKILL")
    this.#script.kill("SIGKILL")
    // A job left in the background may keep the pipe open: nobody reads it any more.
    this.#script.stdout.destroy()
  }
}

function tell(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(pid, signal)
  } catch {
    // Already gone.
  }
}
