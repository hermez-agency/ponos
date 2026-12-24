/**
 * A command of the project's own, run once in a worktree: its setup (`setup.ts`), its CI
 * (`local-ci.ts`).
 *
 * It leads a process group, so that running out of time ends what it started with it. Its
 * output goes straight to a private log, whole; the end of it, where a failure is said, is
 * all a ticket or a session is shown.
 */

import { spawn } from "node:child_process"
import { closeSync, fstatSync, openSync, readSync, writeSync } from "node:fs"
import { constants } from "node:os"
import { dirname } from "node:path"

import { lines } from "@ponos/core"
import { openPrivate, privateDir } from "@ponos/db"

import { NOT_FOUND } from "./shell.ts"

export interface Plan<Source extends string> {
  argv: readonly [string, ...string[]]
  /** The command as a person wrote it. */
  shown: string
  /** Who asked for it. */
  source: Source
}

export interface Ran {
  ok: boolean
  code: number
  /** The end of what it said. */
  tail: string
  seconds: number
  log: string
  timedOut: boolean
}

export interface Running {
  cwd: string
  log: string
  /** One at least. */
  minutes: number
  /** The whole of it: this process's own is not added. */
  environment: NodeJS.ProcessEnv
  /** What the log calls it when it is stopped. */
  called: string
  /** Written at the top of the log. */
  heading?: string
  tail: Tail
}

interface Tail {
  lines: number
  characters: number
}

export async function runCommand({ argv, shown }: Plan<string>, given: Running): Promise<Ran> {
  const { cwd, log, environment, called, heading = "" } = given
  const minutes = Math.max(1, given.minutes)
  const started = performance.now()
  privateDir(dirname(log))
  const output = openPrivate(log, "w")
  try {
    writeSync(output, heading)
    const [command, ...rest] = argv
    const child = spawn(command, rest, { cwd, env: environment, stdio: ["ignore", output, output], detached: true })
    let timedOut = false
    const late = setTimeout(() => {
      timedOut = true
      if (child.pid !== undefined) killGroup(child.pid)
    }, minutes * 60_000)
    const ended = await new Promise<number | Error>((settled) => {
      child.once("error", settled)
      child.once("exit", (code, signal) => settled(code ?? -(signal ? constants.signals[signal] : 1)))
    })
    clearTimeout(late)
    if (ended instanceof Error) {
      writeSync(output, `${shown}: ${ended.message}\n`)
      return { ok: false, code: NOT_FOUND, tail: ended.message, seconds: 0, log, timedOut: false }
    }
    if (timedOut) writeSync(output, `\n[ponos] ${called} stopped after ${minutes} minutes\n`)
    const seconds = (performance.now() - started) / 1000
    return { ok: ended === 0 && !timedOut, code: ended, tail: tailOf(log, given.tail), seconds, log, timedOut }
  } finally {
    closeSync(output)
  }
}

function killGroup(leader: number): void {
  try {
    process.kill(-leader, "SIGKILL")
  } catch {
    // It ended by itself meanwhile.
  }
}

/** The end of a log, read from its end: a CI may well write hundreds of megabytes. */
function tailOf(log: string, most: Tail): string {
  try {
    const descriptor = openSync(log, "r")
    try {
      const size = fstatSync(descriptor).size
      // Four bytes at most to a character.
      const wanted = Buffer.alloc(Math.min(size, 4 * (most.characters + 1)))
      const read = readSync(descriptor, wanted, 0, wanted.length, size - wanted.length)
      const last = lines(wanted.toString("utf8", 0, read)).slice(-most.lines).join("\n")
      return Array.from(last).slice(-most.characters).join("")
    } finally {
      closeSync(descriptor)
    }
  } catch {
    return ""
  }
}
