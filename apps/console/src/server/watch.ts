/**
 * What the console looks at while somebody is looking at it — the `Watch` of `web/live.py`.
 *
 * The board is read every few seconds; the logs, the bell and the pause every second, because
 * that is where « live » happens and it costs next to nothing: the daemon and the CLI write
 * them from another process, so there is nobody to be told by. Only a change reaches the
 * stream, and everything stops with the last browser.
 */

import { currentPause, type Database, goingStandings, recentNotifications, settleNotifications } from "@ponos/db"

import type { Hub, Payload } from "./hub.ts"
import type { Tail } from "./tail.ts"

const TICK = 1000
/** The least a board is left alone between two readings. */
const BOARD_LEAST = 5000

export type BoardTicket = Payload & { id: string; column: string; edited?: string }
export type BoardShown = Payload & { tickets: readonly BoardTicket[] }

/** The board as the page draws it, and when the console last agreed with it. */
export interface BoardSource {
  read: () => BoardShown
  status: () => Payload
}

/**
 * A board in the words it is sent in, each ticket apart: what the next reading is compared
 * with. Spelled once a reading, since three thousand tickets take tens of milliseconds during
 * which nobody is answered. Keys are not sorted: a card is always built in the same order, and
 * one that were not would only be sent again.
 */
export interface Spelled {
  /** Everything but the tickets. */
  frame: string
  /** Each ticket by its id, in the order of the board. */
  tickets: ReadonlyMap<string, string>
}

export function spelled({ tickets, ...frame }: BoardShown): Spelled {
  return { frame: JSON.stringify(frame), tickets: new Map(tickets.map((ticket) => [ticket.id, JSON.stringify(ticket)])) }
}

export interface BoardChanges {
  /** Each ticket that changed or appeared, with the one it now follows, "" for the first. */
  changed: { after: string; ticket: BoardTicket }[]
  removed: string[]
}

/**
 * What a page holding `before` needs to be told to hold `after`; null when only the whole
 * board will do. The page puts each changed ticket behind the one it follows, and leaves the
 * others where they are: those have to be in the same order on both sides.
 */
export function difference(before: Spelled | null, after: Spelled, tickets: readonly BoardTicket[]): BoardChanges | null {
  if (!before || before.frame !== after.frame) return null
  const [were, are] = [before.tickets, after.tickets]
  const stayed = (id: string) => were.get(id) === are.get(id)
  const removed = [...were.keys()].filter((id) => !are.has(id)).toSorted()
  const changed = tickets.flatMap((ticket, index) =>
    stayed(ticket.id) ? [] : [{ after: tickets[index - 1]?.id ?? "", ticket }],
  )
  const kept = [...are.keys()].filter(stayed)
  return [...were.keys()].filter(stayed).join() === kept.join() ? { changed, removed } : null
}

export interface WatchOptions {
  hub: Hub
  tail: Tail
  board: Database
  state: string
  source: BoardSource
  /** Seconds between two readings of the board. */
  interval: number
  /** Where a pass that failed leaves its trace. */
  journal: (line: string, error: Error) => void
}

export class Watch {
  readonly #given: WatchOptions
  #timer: NodeJS.Timeout | undefined
  #nextBoard = 0
  #nudged = false
  /** How many writes asked for a reading: a board read before the last of them is not handed out again. */
  #nudges = 0
  /** The board last published, and how many times it moved: what a browser tells a missed change by. */
  #sent: Spelled | null = null
  #version = 0
  /** The bell and the pause last published. */
  #bell = ""
  #pause: string | undefined
  /** Where the executions of the workflows stood at the last look, null before the first. */
  #going: ReadonlyMap<string, string> | null = null

  constructor(given: WatchOptions) {
    this.#given = given
  }

  /** Look now, and every second for as long as somebody is there to be told. */
  ensureRunning(): void {
    if (this.#timer) return
    this.#nextBoard = 0
    this.#timer = setInterval(() => this.#tick(), TICK)
    setImmediate(() => this.#tick())
  }

  stop(): void {
    clearInterval(this.#timer)
    this.#timer = undefined
  }

  get nudges(): number {
    return this.#nudges
  }

  /**
   * Ask for a board read at the next look, without waiting for it here: a ticket written
   * from the console shows up at once, and the browser does not sit through the reading.
   */
  nudge(): void {
    this.#nudged = true
    this.#nudges += 1
  }

  #tick(): void {
    if (!this.#timer) return
    const { hub, tail, interval, journal } = this.#given
    if (hub.watchers === 0) return this.stop()
    const now = performance.now()
    if (this.#nudged || now >= this.#nextBoard) {
      const force = this.#nudged
      this.#nudged = false
      this.#nextBoard = now + Math.max(BOARD_LEAST, interval * 1000)
      this.refresh(force)
    }
    try {
      tail.pass()
      this.ring()
      this.halted()
      this.advanced()
    } catch (thrown) {
      const error = thrown instanceof Error ? thrown : new Error(String(thrown))
      journal("live: the session logs could not be followed", error)
      hub.publish("notice", { where: "logs", message: firstLine(error) })
    }
  }

  /** Publish the bell when it changed. */
  ring(): void {
    const heard = recentNotifications(this.#given.board)
    const said = JSON.stringify(heard)
    if (said === this.#bell) return
    this.#bell = said
    this.#given.hub.publish("notifications", heard)
  }

  /** Publish the pause when it changed — begun, changed or ended, from here or elsewhere. */
  halted(): void {
    const pause = currentPause(this.#given.state)
    const said = JSON.stringify(pause)
    if (said === this.#pause) return
    this.#pause = said
    this.#given.hub.publish("pause", { pause })
  }

  /**
   * Publish which executions of workflows moved, began or ended since the last look: the page of
   * one reads it again, and none has to ask every few seconds.
   */
  advanced(): void {
    const [before, now] = [this.#going, goingStandings(this.#given.board)]
    this.#going = now
    if (!before) return
    const runs = [...new Set([...before.keys(), ...now.keys()])].filter((id) => before.get(id) !== now.get(id))
    if (runs.length > 0) this.#given.hub.publish("workflows", { runs })
  }

  /**
   * Read the board and publish what it says that is new. A board that has not moved is not
   * news; `force`, a write from the console, sends it whole all the same, to put back a card
   * the page drew ahead.
   */
  refresh(force = false): void {
    const { hub, source, board, journal } = this.#given
    let read: BoardShown
    try {
      read = source.read()
    } catch (thrown) {
      const error = thrown instanceof Error ? thrown : new Error(String(thrown))
      journal("live: the board could not be read", error)
      hub.publish("notice", { where: "board", message: firstLine(error) })
      hub.publish("sync", { ...source.status(), error: firstLine(error) })
      return
    }
    hub.publish("sync", { ...source.status(), error: "" })
    // Every read, moved or not: a bell just rung is only let go of a moment later.
    settleNotifications(board, read.tickets)
    const now = spelled(read)
    const found = difference(this.#sent, now, read.tickets)
    const moved = !found || found.changed.length > 0 || found.removed.length > 0
    if (!moved && !force) return
    const base = this.#version
    this.#version += 1
    this.#sent = now
    const version = this.#version
    hub.publishBoard({ ...read, version }, moved && found ? { ...found, base, version } : null)
  }
}

function firstLine(error: Error): string {
  return error.message.split("\n", 1)[0] ?? ""
}
