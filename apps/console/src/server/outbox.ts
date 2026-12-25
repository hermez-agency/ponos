/**
 * The console's moves, kept on disk until the board confirms each one — the `Outbox` of
 * `web/board.py`.
 *
 * One per ticket: a card moved twice before the first write went out needs the second column
 * on the board, not both one after the other.
 */

import { readFileSync } from "node:fs"
import { dirname } from "node:path"

import { bare, Invalid, lines, PROPERTIES, STATUS } from "@ponos/core"
import {
  type Database,
  isDatabaseFailure,
  type JournalKind,
  type Ledger,
  privateDir,
  quietly,
  StoreError,
  writeAtomic,
  writeBoardJournal,
} from "@ponos/db"
import { z } from "zod"

/** The seconds between two tries of the same write; past them, the card says it failed. */
const BACKOFF = [2, 5, 15, 30, 60, 120, 300]

const Move = z.object({
  page: z.string(),
  column: z.string(),
  status: z.string(),
  /** What the console showed when the move was made: a ticket that says otherwise by then was moved by somebody else. */
  seen: z.string().default(""),
  title: z.string().default(""),
  queued: z.number().default(0),
  attempts: z.number().default(0),
  state: z.enum(["pending", "failed", "conflict"]).default("pending"),
  error: z.string().default(""),
  next_at: z.number().default(0),
})
/** One move made from the console, until the board has it. */
export type Move = z.infer<typeof Move>

class Conflict extends Error {
  readonly found: string

  constructor(found: string) {
    super(`The board already says ${found}`)
    this.found = found
  }
}

function clock(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(11, 19)
}

export interface OutboxOptions {
  /**
   * `web/outbox.json` of the state. None for a command: the file is the running console's, and
   * a command flushes its own moves before it ends.
   */
  path?: string
  board: Database
  ledger: () => Ledger
  /** A write went out, or was let go of: the board is worth reading again. */
  changed: () => void
  /** What a ticket says, now that this console wrote it. */
  wrote: (page: string, status: string) => void
  now?: () => number
}

export class Outbox {
  readonly #given: OutboxOptions
  readonly #now: () => number
  readonly #moves = new Map<string, Move>()
  #timer: NodeJS.Timeout | undefined

  constructor(given: OutboxOptions) {
    this.#given = given
    this.#now = given.now ?? (() => Date.now() / 1000)
    for (const move of given.path ? kept(given.path) : []) this.#moves.set(bare(move.page), move)
    if (this.#moves.size > 0) this.#wake()
  }

  put({ page, column, status, seen, title }: Pick<Move, "page" | "column" | "status" | "seen" | "title">): void {
    const move: Move = { page, column, status, seen, title, queued: this.#now(), attempts: 0, state: "pending", error: "", next_at: 0 }
    this.#moves.set(bare(page), move)
    this.#save()
    this.#wake()
  }

  /**
   * Move a ticket now rather than in a moment. For one that is filed away with a word about it:
   * a comment under a blocked ticket is an answer, and would wake it before a queued move came.
   */
  now(move: Pick<Move, "page" | "status" | "seen">): void {
    try {
      this.#send(move)
    } catch (error) {
      throw error instanceof Conflict ? new Invalid(`the ticket was moved meanwhile, to ${error.found}`) : error
    }
  }

  /** Every move not yet confirmed, by ticket: what the cards wear. */
  marks(): Map<string, Move> {
    return new Map([...this.#moves].map(([key, move]) => [key, { ...move }]))
  }

  /**
   * Try the failed writes again, and let go of the conflicts: asking for a
   * resynchronisation is saying you have seen what the console would not overwrite.
   */
  retry(): void {
    for (const [key, move] of this.#moves) {
      if (move.state === "conflict") this.#moves.delete(key)
      else if (move.state === "failed") this.#moves.set(key, { ...move, state: "pending", attempts: 0, next_at: 0 })
    }
    this.#save()
    this.#wake()
  }

  stop(): void {
    clearTimeout(this.#timer)
  }

  /** Once the request that asked is answered. */
  #wake(within = 0): void {
    clearTimeout(this.#timer)
    if (!this.#given.path) return
    this.#timer = setTimeout(() => void this.flush(), within)
    this.#timer.unref()
  }

  /** Send every move that is due, and come back when the next one is: in how many seconds, 0 when none waits. */
  flush(): number {
    const due = [...this.#moves].filter(([, move]) => move.state === "pending" && move.next_at <= this.#now())
    for (const [key, move] of due) {
      const left = this.#attempt(key, { ...move, attempts: move.attempts + 1 })
      if (left) this.#moves.set(key, left)
      else this.#moves.delete(key)
      this.#save()
    }
    if (due.length > 0) this.#given.changed()
    const waiting = [...this.#moves.values()].filter((move) => move.state === "pending").map((move) => move.next_at)
    if (waiting.length === 0) return 0
    const within = Math.max(0.5, Math.min(...waiting) - this.#now())
    this.#wake(within * 1000)
    return within
  }

  /** One try: null once the board has it, else the move, saying why not. */
  #attempt(key: string, move: Move): Move | null {
    const { status, seen, attempts } = move
    try {
      this.#send(move)
    } catch (error) {
      if (error instanceof Conflict) {
        const showed = `(the console showed ${seen}); not overwritten`
        const said = `moved to ${status} from the console, but the board already says ${error.found} ${showed}`
        this.#note("conflict", key, move, said)
        return { ...move, state: "conflict", error: error.message }
      }
      if (!(error instanceof StoreError) && !isDatabaseFailure(error)) throw error
      const why = lines((error as Error).message)[0] ?? ""
      const wait = BACKOFF[attempts - 1]
      if (wait !== undefined) return { ...move, error: why, next_at: this.#now() + wait }
      this.#note("write-failed", key, move, `${status} not written after ${attempts} attempt(s): ${why}`)
      return { ...move, state: "failed", error: why }
    }
    const times = `asked ${clock(move.queued)} · confirmed ${clock(this.#now())} · ${attempts} attempt(s)`
    this.#note("console→board", key, move, `${seen || "—"} → ${status} · ${times}`)
    return null
  }

  /** Read, write, read back: a ticket somebody moved since the console showed it is left as it is. */
  #send({ page, status, seen }: Pick<Move, "page" | "status" | "seen">): void {
    const ledger = this.#given.ledger()
    const says = () => String(ledger.page(page).properties[PROPERTIES.status] ?? "")
    const found = says()
    if (found === status) return
    if (seen && found !== seen) throw new Conflict(found || "no status")
    ledger.update(page, { [PROPERTIES.status]: status })
    const now = says()
    // A ticket made ready whose moment has not come is kept waiting: the move taken, not refused.
    if (now !== status && !(status === STATUS.ready && now === STATUS.waiting)) {
      throw new StoreError(`written, but the page still says ${now || "no status"}`)
    }
    this.#given.wrote(page, now)
  }

  #note(what: JournalKind, page: string, { title }: Move, detail: string): void {
    const { board } = this.#given
    quietly(undefined, () => writeBoardJournal(board, [{ what, collection: "tickets", page, title, detail }]))
  }

  /** Whole or not at all, and never a reason for a write to fail. */
  #save(): void {
    const { path } = this.#given
    if (!path) return
    try {
      privateDir(dirname(path))
      writeAtomic(path, JSON.stringify([...this.#moves.values()]))
    } catch {
      // Kept in memory: a console that restarts now forgets the move, and the card is where it was.
    }
  }
}

function kept(path: string): Move[] {
  try {
    const held: unknown = JSON.parse(readFileSync(path, "utf8"))
    return Array.isArray(held) ? held.flatMap((one) => Move.safeParse(one).data ?? []) : []
  } catch {
    return []
  }
}
