/**
 * What holds a session once the runner that started it has gone — `tether.py`.
 *
 * As the runner's own child, a session went with it: a restart, an update, a crash, and an
 * hour of work was thrown away. So it is this process's child, in a session of its own, which
 * feeds the prompt, writes the stream into the log line by line with the vault's secrets
 * masked, and writes how the CLI ended into `<log>.code`. Whoever follows it reads files.
 *
 * **Node alone, and nothing of Ponos**: the version that started the session can be removed
 * by an update without the session noticing. The specification comes on the standard input, so
 * that neither the prompt nor the secrets touch the disk; the session's id on the command
 * line is what tells this process from another one that would reuse its pid.
 *
 * SIGTERM is caught and not obeyed: the group is signalled as a whole, and this process has to
 * outlive the CLI by the moment it takes to write its code.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process"
import { closeSync, openSync, renameSync, writeFileSync, writeSync } from "node:fs"
import { constants } from "node:os"
import type { Readable, Writable } from "node:stream"
import { text } from "node:stream/consumers"

interface Specification {
  command: [string, ...string[]]
  cwd: string
  log: string
  stderr: string
  code: string
  environment: Record<string, string>
  prompt: string
  /** What is masked, the longest first. */
  forms: string[]
}

const PRIVATE = 0o600
const MASK = "••••"

for (const signal of ["SIGTERM", "SIGHUP"] as const) process.on(signal, () => {})

const spec = JSON.parse(await text(process.stdin)) as Specification
const [log, errors] = [openSync(spec.log, "w", PRIVATE), openSync(spec.stderr, "w", PRIVATE)]

function write(line: Buffer): void {
  let kept: Buffer = line
  if (spec.forms.length > 0) {
    kept = Buffer.from(spec.forms.reduce((masked, form) => masked.replaceAll(form, MASK), line.toString()))
  }
  for (let at = 0; at < kept.length; ) at += writeSync(log, kept, at)
}

let over = false

/** In one step: a reader that sees the file sees the whole number. */
function end(code: number): void {
  if (over) return
  over = true
  closeSync(log)
  closeSync(errors)
  writeFileSync(`${spec.code}.part`, String(code), { mode: PRIVATE })
  renameSync(`${spec.code}.part`, spec.code)
}

const [binary, ...args] = spec.command
const cli = spawn(binary, args, { cwd: spec.cwd, env: spec.environment, stdio: ["pipe", "pipe", errors] }) as ChildProcessByStdio<
  Writable,
  Readable,
  null
>

let rest: Buffer[] = []
cli.stdout.on("data", (chunk: Buffer) => {
  let from = 0
  for (let at = chunk.indexOf(10); at >= 0; at = chunk.indexOf(10, from)) {
    write(Buffer.concat([...rest, chunk.subarray(from, at + 1)]))
    rest = []
    from = at + 1
  }
  if (from < chunk.length) rest.push(chunk.subarray(from))
})
cli.stdin.on("error", () => {}) // It left without reading its prompt: its code says the rest.
cli.stdin.end(spec.prompt)
cli.once("error", (error) => {
  if (cli.pid !== undefined) return
  writeSync(errors, `${error.message}\n`)
  end(127)
})
cli.once("close", (code, signal) => {
  if (over) return
  if (rest.length > 0) write(Buffer.concat(rest))
  end(code ?? -(signal ? constants.signals[signal] : 1))
})
