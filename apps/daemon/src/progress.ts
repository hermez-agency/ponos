/**
 * The one line of the board's `Progress` column, which a card shows from a phone while its
 * session works — the writing half of `progress.py`.
 *
 * **A cadence, not a stream**: a session emits several events a second, and what is written is
 * the last step, at most once an interval. **It never fails a ticket**: three refusals of the
 * board in a row switch the line off for the rest of the session.
 *
 * The Python writes it from a thread of its own, because a slow board would have stopped the
 * reading of the session's pipe. Here the session writes to a file, which waits for nobody.
 */

import { describeEvent, oneLine, PLAN, planSummary, readPlan, type Step, stepLine, type StreamEvent } from "@ponos/core"
import { isDatabaseFailure, StoreError } from "@ponos/db"

/** In seconds: short enough to feel live, long enough that a card is not rewritten under the eyes. */
const CADENCE = 10
const MOST_FAILURES = 3

export interface LiveOptions {
  /** Write the column. */
  publish: (line: string) => void
  /** In seconds, one at least. */
  interval?: number
  say?: (message: string) => void
}

export class Live {
  /** How many steps it has told. */
  written = 0
  readonly #publish: (line: string) => void
  readonly #say: (message: string) => void
  readonly #interval: number
  #flushed = performance.now()
  #waiting = 0
  #latest = ""
  #plan = ""
  #failures = 0
  #off = false

  constructor({ publish, interval = CADENCE, say = () => {} }: LiveOptions) {
    this.#publish = publish
    this.#say = say
    this.#interval = Math.max(1, interval) * 1000
  }

  get isOff(): boolean {
    return this.#off
  }

  event(event: StreamEvent): void {
    for (const step of describeEvent(event)) this.add(step)
  }

  /** The same line twice in a row says nothing the first one did not. */
  add(step: Step): void {
    const line = stepLine(step)
    if (this.#off || line === this.#latest) return
    this.#latest = line
    this.#waiting += 1
    if (step.label === PLAN) this.#plan = planSummary(readPlan(step.detail))
    if (performance.now() - this.#flushed >= this.#interval) this.flush()
  }

  /** Write what has accumulated. */
  flush(): void {
    this.#flushed = performance.now()
    if (this.#off || this.#waiting === 0) return
    this.written += this.#waiting
    this.#waiting = 0
    this.#write(this.#plan || oneLine(this.#latest))
  }

  /** The session is over: the ticket's report speaks now, and the column says nothing more. */
  close(): void {
    this.flush()
    if (!this.#off && this.written > 0) this.#write("")
  }

  #write(line: string): void {
    try {
      this.#publish(line)
      this.#failures = 0
    } catch (error) {
      if (!(error instanceof StoreError) && !isDatabaseFailure(error)) throw error
      this.#failures += 1
      if (this.#failures < MOST_FAILURES) return
      this.#off = true
      this.#say(`    ! live steps switched off for this ticket: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}
