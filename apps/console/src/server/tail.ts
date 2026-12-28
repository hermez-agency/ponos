/**
 * The session logs, read forward and turned into steps as they are written — the `Tail` of
 * `web/live.py`.
 */

import { closeSync, fstatSync, openSync, readdirSync, readSync, statSync } from "node:fs"
import { join } from "node:path"

import { describeEvent, round, trimEnd } from "@ponos/core"
import { ticketOfLog } from "@ponos/db"

import type { Hub } from "./hub.ts"

/** A log stops being live this long after its last write: past that, the session is over. */
const IDLE = 180_000
/**
 * A log written to this lately may still be written to: a session waiting on a long command
 * says nothing for much more than `IDLE`, and its next line is awaited every second.
 */
const FOLLOWED = 6 * 3_600_000
/** How often every log is dated all the same, for one older than that taken up again. */
const SURVEY = 30_000
/** What of a session already running is shown when the console opens: where the work *is*. */
const OPENING = 200_000
/** How much of a log is read at a time, from its end, to find its last line. */
const ENDING = 64 * 1024

const NEWLINE = 0x0a

export interface LiveSession {
  /** The ticket's short id. */
  source: string
  log: string
}

/** `work` on the open file, or `otherwise` when it cannot be read: a log may go at any moment. */
function reading<T>(path: string, otherwise: T, work: (descriptor: number, size: number) => T): T {
  let descriptor: number | undefined
  try {
    descriptor = openSync(path, "r")
    return work(descriptor, fstatSync(descriptor).size)
  } catch {
    return otherwise
  } finally {
    if (descriptor !== undefined) closeSync(descriptor)
  }
}

function bytesOf(descriptor: number, from: number, to: number): Buffer {
  const bytes = Buffer.alloc(Math.max(0, to - from))
  return bytes.subarray(0, readSync(descriptor, bytes, 0, bytes.length, from))
}

/** The session logs, the oldest first: a name opens on its date. */
export function logNames(folder: string): string[] {
  try {
    return readdirSync(folder).filter((name) => name.endsWith(".jsonl")).toSorted()
  } catch {
    return []
  }
}

interface Dated {
  name: string
  written: number
}

/** These logs, and when each was last written to. */
function dated(folder: string, names: readonly string[]): Dated[] {
  return names.flatMap((name) => {
    const found = statSync(join(folder, name), { throwIfNoEntry: false })
    return found ? [{ name, written: found.mtimeMs }] : []
  })
}

const writtenWithin = (logs: readonly Dated[], span: number) => logs.filter(({ written }) => Date.now() - written <= span)

/**
 * The last line of a file, read backwards a block at a time: the final `result` line holds
 * the whole answer, and a tail shorter than it would cut off the part that says what it is.
 */
function lastLine(descriptor: number, size: number): string {
  let tail = Buffer.alloc(0)
  for (let end = size; end > 0; end -= ENDING) {
    tail = Buffer.concat([bytesOf(descriptor, Math.max(0, end - ENDING), end), tail])
    const body = trimEnd(tail.toString("latin1"), "\r\n")
    const cut = body.lastIndexOf("\n")
    if (cut >= 0) return tail.subarray(cut + 1, body.length).toString("utf8")
  }
  return trimEnd(tail.toString("utf8"), "\r\n")
}

export function eventOf(line: string): Record<string, unknown> | null {
  try {
    const event: unknown = JSON.parse(line)
    return typeof event === "object" && event !== null ? { ...event } : null
  } catch {
    return null
  }
}

/** Whether this session said its last word: a `result` line, at the end. */
export function answeredLog(path: string): boolean {
  const last = reading(path, null, lastLine)
  if (last === null) return false
  const event = eventOf(last)
  // Still being written: the type is the first thing on the line, and enough to tell.
  return event ? event["type"] === "result" : /^\s*\{\s*"type"\s*:\s*"result"/.test(last.slice(0, 256))
}

/** How long a ticket's last finished session took, in minutes: its newest log that said its last word. */
export function lasted(folder: string, short: string): number | null {
  for (const name of logNames(folder).filter((one) => one.endsWith(`-${short}.jsonl`)).toReversed()) {
    const { type, duration_ms: took } = eventOf(reading(join(folder, name), "", lastLine)) ?? {}
    if (type === "result" && typeof took === "number" && took > 0) return round(took / 6000) / 10
  }
  return null
}

/**
 * The sessions running now, the latest written first. The log was written lately, its last
 * line is not the answer, and something is in flight: a log left by a session nobody
 * follows looks alive for as long as `IDLE`.
 */
export function activeSessions(folder: string, held: () => boolean): LiveSession[] {
  return sessionsOf(folder, writtenWithin(dated(folder, logNames(folder)), IDLE), held)
}

function sessionsOf(folder: string, live: readonly Dated[], held: () => boolean): LiveSession[] {
  const going = live.filter(({ name }) => !answeredLog(join(folder, name)))
  if (going.length === 0 || !held()) return []
  return going
    .toSorted((one, other) => other.written - one.written)
    .map(({ name }) => ({ source: ticketOfLog(name), log: name }))
}

export class Tail {
  readonly #hub: Hub
  readonly #folder: string
  readonly #held: () => boolean
  /** Where each log was read to: one already read when the console opens is not replayed whole. */
  readonly #offsets = new Map<string, number>()
  /** The sessions last announced; undefined until the first pass, which always speaks. */
  #running: string | undefined
  /** The logs there at the last pass, those of them written to lately, and when all were last dated. */
  #known: ReadonlySet<string> = new Set()
  #followed: ReadonlySet<string> = new Set()
  #surveyed = -Infinity

  constructor(hub: Hub, folder: string, held: () => boolean) {
    this.#hub = hub
    this.#folder = folder
    this.#held = held
  }

  pass(): void {
    const live = this.#live()
    for (const { name } of live) this.#read(name)
    this.#announce(live)
  }

  /**
   * The logs written to recently enough to belong to a session in flight. The folder keeps
   * weeks of them, and dating each one every second was most of what an idle console did: only
   * the new ones and those written to lately are, and all of them now and then.
   */
  #live(): Dated[] {
    const names = logNames(this.#folder)
    const now = performance.now()
    const survey = now - this.#surveyed >= SURVEY
    if (survey) this.#surveyed = now
    const logs = dated(
      this.#folder,
      survey ? names : names.filter((name) => this.#followed.has(name) || !this.#known.has(name)),
    )
    this.#known = new Set(names)
    this.#followed = new Set(writtenWithin(logs, FOLLOWED).map(({ name }) => name))
    return writtenWithin(logs, IDLE)
  }

  /**
   * Say which sessions are running, whenever that changes. A step says a session is alive;
   * nothing in the log says, as a step, that it is over.
   */
  #announce(live: readonly Dated[]): void {
    const sessions = sessionsOf(this.#folder, live, this.#held)
    const said = JSON.stringify(sessions)
    if (said === this.#running) return
    this.#running = said
    this.#hub.publish("sessions", { sessions })
  }

  #read(log: string): void {
    const text = reading(join(this.#folder, log), "", (descriptor, size) => {
      const known = this.#offsets.get(log) ?? Math.max(0, size - OPENING)
      const from = size < known ? 0 : known // truncated or replaced: start over
      const bytes = bytesOf(descriptor, from, size)
      // A line half written is the next pass's.
      const whole = bytes.lastIndexOf(NEWLINE) + 1
      this.#offsets.set(log, from + whole)
      return bytes.subarray(0, whole).toString("utf8")
    })
    for (const line of text.split("\n")) {
      for (const step of describeEvent(eventOf(line) ?? {})) {
        this.#hub.publish("step", { source: ticketOfLog(log), log, ...step })
      }
    }
  }
}
