/**
 * A line typed to `ponos` on a home of its own, and what is kept of it: what it said on both
 * outputs, its exit code, and at the end every table of the board — see kept.ts of the console.
 *
 * The `PATH` of these homes holds git and flock alone: no systemd, no desktop, no
 * terminal, so that nothing typed here reaches anybody.
 */

import { spawn } from "node:child_process"
import { dirname, join, resolve } from "node:path"

import { expect } from "vitest"

import type { Home } from "../../console/test/support.ts"
import { Desk } from "../../console/test/desk.ts"

const ROOT = resolve(import.meta.dirname, "../../..")
const MAIN = join(ROOT, "apps/cli/dist/main.js")

export const CONFIGURATION = '[runner]\nlanguage = "fr"\nauto_update = false\n\n[web]\nurl = "https://ponos.example"\n'

export interface Said {
  code: number | null
  out: string
  err: string
}

export function launched(command: string, args: readonly string[], environment: Record<string, string>, stdin = ""): Promise<Said> {
  return new Promise((answered, failed) => {
    const child = spawn(command, args, { cwd: ROOT, env: environment, stdio: "pipe" })
    const said = { out: "", err: "" }
    child.stdout.setEncoding("utf8").on("data", (text: string) => (said.out += text))
    child.stderr.setEncoding("utf8").on("data", (text: string) => (said.err += text))
    child.once("error", failed)
    child.once("close", (code) => answered({ code, ...said }))
    // A command that reads nothing may be gone before it is written to.
    child.stdin.on("error", () => {})
    child.stdin.end(stdin)
  })
}

export const typed = (at: Home, line: readonly string[], stdin?: string): Promise<Said> =>
  launched(process.execPath, [MAIN, ...line], at.environment, stdin)

/** What a minute changes between two launches, and what each draws: a client, a token, a factor. */
const still = (text: string) =>
  text
    // The load of whatever runs the tests.
    .replace(/^.*Charge de [\d.]+ sur la dernière minute.*\n/m, "")
    .replace(/ENOENT: no such file or directory, \w+ /g, "MISSING ")
    .replace(/\b(Ponos|ponos) \d+\.\d+\.\d+\S*/g, "$1 VERSION")
    .replace(/\b(ponos-(?:export|migration)|before-(?:migration|import))-[\d-]+\d/g, "$1-WHEN")
    .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(\+\d\d:\d\d|Z)?/g, "MOMENT")
    .replace(/\d\d:\d\d/g, "CLOCK")
    .replace(/\blocal-[0-9a-f]{8}\b/g, "local-CLIENT")
    .replace(/(?<![\w-])([\w-]{43}|[A-Z2-7]{32})(?![\w-])/g, "DRAWN")
    .replace(/\bpid \d+/g, "pid N")
    .replace(/, \d+ s\)/g, ", N s)")
    .split("\n")
const settled = ({ code, err, out }: Said) => ({ code, out: still(out), err: still(err) })

export class Lines extends Desk {
  /** What it says of a line, kept by nobody. `HOME/…` in a line is a path under this home. */
  type(line: readonly string[], stdin?: string): Promise<Said> {
    const at = dirname(dirname(this.home.state))
    return typed(this.home, line.map((word) => word.replace(/^HOME(?=\/)/, at)), stdin)
  }

  /** What it says of a line, kept; `code` says it did what was meant. */
  async say(line: readonly string[], { code = 0, stdin }: { code?: number; stdin?: string } = {}): Promise<Said> {
    const said = await this.type(line, stdin)
    const about = `ponos ${line.join(" ")}`
    this.expectKept(settled(said), about)
    expect.soft(said.code, `${about} answered: ${said.err || said.out}`).toBe(code)
    return said
  }
}
