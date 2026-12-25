/**
 * What the runner says of itself, and `ponos.log`, where it stays — `log.py`.
 *
 * Every program of the daemon's writes here, and most of them speak a protocol on their
 * standard output: until `openJournal` is called, a line goes to the standard error and nowhere
 * else. The daemon and the commands open it: the line is said on the output, as it was
 * written, and kept in the file with its date and, for an error, its trace.
 *
 * **Nothing secret reaches either**: a trace carries what failed, and a token is often part of it.
 */

import { closeSync, openSync, readSync, renameSync, statSync, writeSync } from "node:fs"
import { dirname, join } from "node:path"

import { firstLine, lines, masked } from "@ponos/core"
import { logsDir, openPrivate, privateDir } from "@ponos/db"

/** A megabyte a file, five kept: a few weeks of a busy runner, and nothing that fills a disk. */
const SIZE = 1_000_000
const KEPT = 5
/** What is read at most of its end. */
const TAIL_BYTES = 256_000

type Level = "INFO" | "WARNING" | "ERROR"

interface Journal {
  /** Asked at the first line: a command that says nothing makes no folder. */
  state: () => string
  mask: (text: string) => string
}

let opened: Journal | null = null

/** From now on, what is said goes to the standard output and to `ponos.log`. */
export function openJournal(journal: Journal): void {
  opened = journal
}
export function closeJournal(): void {
  opened = null
}

export const journalPath = (state: string): string => join(logsDir(state), "ponos.log")

const two = (value: number) => String(value).padStart(2, "0")
const stampOf = (now: Date) =>
  `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ` +
  `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`

/** Turned over by its name each time: two processes write it, and either may have done it. */
function keep({ state }: Journal, level: Level, text: string): void {
  try {
    const path = journalPath(state())
    const line = Buffer.from(`${stampOf(new Date())} ${level} ponos: ${text}\n`)
    if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) + line.length > SIZE) turnOver(path)
    privateDir(dirname(path))
    const file = openPrivate(path, "a")
    try {
      writeSync(file, line)
    } finally {
      closeSync(file)
    }
  } catch {
    // A read-only state directory: the output still has the line.
  }
}

function turnOver(path: string): void {
  for (let number = KEPT; number > 0; number -= 1) {
    const from = number === 1 ? path : `${path}.${number - 1}`
    if (statSync(from, { throwIfNoEntry: false })) renameSync(from, `${path}.${number}`)
  }
}

function write(level: Level, message: string): void {
  if (!opened) return console.error(level === "INFO" ? message : `${level.toLowerCase()}: ${message}`)
  const said = masked(opened.mask(message))
  // Its trace is the file's: the output keeps the sentence.
  process.stdout.write(`${level === "ERROR" ? firstLine(new Error(said)) : said}\n`)
  keep(opened, level, said)
}

export const log = {
  info: (message: string): void => write("INFO", message),
  warning: (message: string): void => write("WARNING", message),
  error: (message: string): void => write("ERROR", message),
  /** For the file alone: what the screen has already said, or a step nobody asked to watch. */
  quiet: (message: string): void => {
    if (opened) keep(opened, "INFO", masked(opened.mask(message)))
  },
}

/** The last lines of `ponos.log`: none when it was never written. */
export function journalTail(state: string, count = 500): string[] {
  let file: number
  try {
    file = openSync(journalPath(state), "r")
  } catch {
    return []
  }
  try {
    const { size } = statSync(journalPath(state))
    const from = Math.max(0, size - TAIL_BYTES)
    const read = Buffer.alloc(size - from)
    readSync(file, read, 0, read.length, from)
    // The first line was cut in the middle.
    return lines(read.toString("utf8")).slice(from > 0 ? 1 : 0).slice(-count)
  } finally {
    closeSync(file)
  }
}
