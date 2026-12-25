/**
 * The same line typed twice: to the installed `ponos` on one home, to this one on its twin.
 *
 * What each said on both outputs, its exit code, and at the end every table of the two
 * boards. The `PATH` of these homes holds git and flock alone: no systemd, no desktop, no
 * terminal, so that nothing typed here reaches anybody.
 */

import { spawn } from "node:child_process"
import { dirname, join, resolve } from "node:path"

import { expect } from "vitest"

import { type Home, twin } from "../../console/test/support.ts"
import { Pair, type Sides } from "../../console/test/twins.ts"
import { PYTHON_PATH } from "../../../packages/db/test/support.ts"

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

const installed = (at: Home, line: readonly string[], stdin?: string): Promise<Said> =>
  launched(PYTHON_PATH, ["-m", "ponos", ...line], { ...at.environment, PYTHONPATH: join(ROOT, "src") }, stdin)

/** What a minute changes between two launches, and what each draws for itself: a client, a token, a factor. */
const still = (text: string) =>
  text
    // The Python looks at the reserve at every run, this one once a session is about to start.
    .replace(/^ {2}! subscription usage unknown .*\n/m, "")
    // The load of whatever runs the tests, asked by the two a moment apart.
    .replace(/^.*Charge de [\d.]+ sur la dernière minute.*\n/m, "")
    // The same missing file, in the words of each language.
    .replace(/(?:\[Errno 2\] No such file or directory: |ENOENT: no such file or directory, \w+ )/g, "MISSING ")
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

export class Lines extends Pair {
  static on(at: Home): Lines {
    return new Lines({ python: at, built: twin(at) })
  }

  /** What each says of it, compared by nobody. */
  async both(line: readonly string[], stdin?: string): Promise<Sides<Said>> {
    const at = ({ state }: Home) => line.map((word) => word.replace(/^HOME(?=\/)/, dirname(dirname(state))))
    const { built: ours, python: theirs } = this.homes
    const [python, built] = await Promise.all([installed(theirs, at(theirs), stdin), typed(ours, at(ours), stdin)])
    return { python, built }
  }

  /**
   * The same on both sides; the Python's answer is the one expected. `code` says it did what
   * was meant, and `HOME/…` in a line is a path under the home of each.
   */
  async same(line: readonly string[], { code = 0, stdin }: { code?: number; stdin?: string } = {}): Promise<Sides<Said>> {
    const { python, built } = await this.both(line, stdin)
    const about = `ponos ${line.join(" ")}`
    this.expectAlike(settled(built), settled(python), about)
    expect.soft(python.code, `${about} answered: ${python.err || python.out}`).toBe(code)
    return { python, built }
  }
}
