/**
 * One command, and its answer — `git.run`.
 *
 * Asynchronous where the Python blocked a thread: the daemon has one, and a clone of ten
 * minutes on it would stop every session's journal with it. A command that could not start,
 * or outlived its time, is an answer like any other: every caller already knows what to do
 * with a command that failed.
 */

import { spawn } from "node:child_process"
import { accessSync, constants, statSync } from "node:fs"
import { delimiter, isAbsolute, join } from "node:path"
import { setTimeout as pause } from "node:timers/promises"

export interface Result {
  code: number
  out: string
  err: string
  ok: boolean
}

export interface Running {
  cwd?: string | undefined
  /** In seconds. */
  timeout?: number
  /** Added to this process's own environment; undefined takes one away. */
  environment?: Readonly<Record<string, string | undefined>>
}

/** What `timeout(1)` answers for a command it had to stop. */
export const TIMED_OUT = 124
/** What a shell answers for a command that is not there. */
export const NOT_FOUND = 127

export function result(code: number, out = "", err = ""): Result {
  return { code, out: out.trim(), err: err.trim(), ok: code === 0 }
}

export function run(args: readonly string[], { cwd, timeout = 300, environment }: Running = {}): Promise<Result> {
  const [command = "", ...rest] = args
  return new Promise((answered) => {
    const child = spawn(command, rest, {
      cwd,
      env: { ...process.env, ...environment },
      stdio: ["ignore", "pipe", "pipe"],
    })
    const said = { out: [] as Buffer[], err: [] as Buffer[] }
    child.stdout.on("data", (chunk: Buffer) => said.out.push(chunk))
    child.stderr.on("data", (chunk: Buffer) => said.err.push(chunk))
    const texts = () => [Buffer.concat(said.out).toString().trim(), Buffer.concat(said.err).toString().trim()] as const
    const late = setTimeout(() => {
      child.kill("SIGKILL")
      // What it started may hold the pipes open long after it: not waited for.
      child.stdout.destroy()
      child.stderr.destroy()
      const [out, err] = texts()
      const why = `${args.slice(0, 3).join(" ")}: timed out after ${timeout}s`
      answered(result(TIMED_OUT, out, [why, err || out].filter(Boolean).join("\n")))
    }, timeout * 1000)
    child.once("error", (error) => {
      clearTimeout(late)
      answered(result(NOT_FOUND, "", error.message))
    })
    child.once("close", (code) => {
      clearTimeout(late)
      answered(result(code ?? -1, ...texts()))
    })
  })
}

/** Where the command is in the `PATH`, or "". */
export function which(command: string, path = process.env["PATH"] ?? ""): string {
  const places = command.includes("/") ? [command] : path.split(delimiter).map((folder) => join(folder || ".", command))
  return places.find(isExecutable) ?? ""
}

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** A word as a shell reads it back whole. */
export function quoted(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'"'"'`)}'`
}

export function absolute(path: string, from: string): string {
  return isAbsolute(path) ? path : join(from, path)
}

/** The lines of an output that say something, trimmed. */
export function spoken(...outputs: string[]): string[] {
  return outputs
    .join("\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}

export const seconds = (count: number): Promise<void> => pause(count * 1000)
