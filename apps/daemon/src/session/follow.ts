/**
 * Reading a session's log as it is written, until the session has ended.
 *
 * Files rather than a pipe, so that whoever runs next reads the very same ones. The deadline is
 * the session's own, counted from its start: a runner that adopts it an hour in does not give
 * it an hour more.
 */

import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs"
import { constants } from "node:os"

import { log } from "../log.ts"
import { seconds } from "../shell.ts"
import { delivered, deliveredSize, messageEvent } from "../steering.ts"
import { endGroup } from "./group.ts"
import { type Handle, hasEnded, isAlive } from "./handle.ts"
import { blocksOf, eventOf, type StreamEvent, textOf } from "./stream.ts"

/** How often the log is looked at for new lines, in seconds. */
const LOOK = 0.1
const CHUNK = 1 << 20

export interface Following {
  /** Sees every event as it arrives. One that throws is dropped, never the session. */
  onEvent?: ((event: StreamEvent) => void) | undefined
  /** Ends the session when it is aborted: a stop somebody asked for. */
  stop?: AbortSignal | undefined
  /** How many bytes of the log whoever followed it before has already reported. */
  skip?: number
}

export interface Followed {
  final: StreamEvent | null
  texts: string[]
  code: number
  interrupted: boolean
  timedOut: boolean
}

/** A file read where it was left, that may not be there yet. */
class Growing {
  readonly #path: string
  readonly #chunk = Buffer.alloc(CHUNK)
  #descriptor: number | null = null

  constructor(path: string) {
    this.#path = path
  }

  read(): Buffer {
    try {
      this.#descriptor ??= openSync(this.#path, "r")
      return Buffer.from(this.#chunk.subarray(0, readSync(this.#descriptor, this.#chunk)))
    } catch {
      return Buffer.alloc(0)
    }
  }

  close(): void {
    if (this.#descriptor !== null) closeSync(this.#descriptor)
  }
}

export async function follow(handle: Handle, { onEvent, stop, skip = 0 }: Following = {}): Promise<Followed> {
  const found: Followed = { final: null, texts: [], code: 0, interrupted: false, timedOut: false }
  let listener = onEvent
  const tell = (event: StreamEvent) => {
    try {
      listener?.(event)
    } catch (error) {
      log.error(`live report dropped: ${error instanceof Error ? error.message : String(error)}`)
      listener = undefined
    }
  }
  const take = (line: string, reported: boolean) => {
    const event = eventOf(line)
    if (!event) return
    if (!reported) tell(event)
    if (event["type"] === "result") found.final = event
    if (event["type"] === "assistant") {
      found.texts.push(...blocksOf(event).filter((block) => block["type"] === "text").map((block) => textOf(block["text"])))
    }
  }
  // What the hooks handed over before a runner that adopts the session is in the journal already.
  let handed = skip ? deliveredSize(handle.session) : 0
  let consumed = 0
  let rest: Buffer[] = []
  const reading = new Growing(handle.log)
  try {
    for (;;) {
      // Asked before the log is read: what is written meanwhile is then never missed.
      const ended = hasEnded(handle)
      const chunk = reading.read()
      let from = 0
      for (let at = chunk.indexOf(10); at >= 0; at = chunk.indexOf(10, from)) {
        const line = Buffer.concat([...rest, chunk.subarray(from, at)])
        rest = []
        from = at + 1
        consumed += line.length + 1
        take(line.toString(), consumed <= skip)
      }
      if (from < chunk.length) rest.push(chunk.subarray(from))
      const said = delivered(handle.session, handed)
      handed = said.offset
      for (const message of said.messages) tell(messageEvent(message))
      if (ended && chunk.length === 0) {
        const last = eventOf(Buffer.concat(rest).toString())
        if (last?.["type"] === "result") found.final = last
        break
      }
      if (!ended && stop?.aborted && !found.interrupted) {
        found.interrupted = true
        await endGroup(handle.pid)
      } else if (!ended && !found.timedOut && Date.now() / 1000 >= handle.started + handle.timeoutMinutes * 60) {
        found.timedOut = true
        await endGroup(handle.pid)
      } else if (chunk.length === 0) {
        await seconds(LOOK)
      }
    }
  } finally {
    reading.close()
  }
  found.code = await codeOf(handle)
  return found
}

/** How the CLI ended, as the tether wrote it; a killed tether wrote nothing. */
async function codeOf(handle: Handle): Promise<number> {
  for (let left = 40; left > 0 && !existsSync(handle.code) && isAlive(handle); left -= 1) await seconds(0.05)
  try {
    const written = readFileSync(handle.code, "utf8").trim()
    return /^-?\d+$/.test(written) ? Number(written) : -constants.signals.SIGKILL
  } catch {
    return -constants.signals.SIGKILL
  }
}
