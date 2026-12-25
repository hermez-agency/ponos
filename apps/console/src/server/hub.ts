/**
 * The events of the console, told to every browser connected — the `Hub` of `web/live.py`.
 *
 * Every event is numbered, and the number is the SSE id: a browser that reconnects after a
 * suspend hands back the last one it saw, and gets what it missed rather than everything a
 * second time.
 */

/** What a browser reconnecting is given to catch up with: a session's steps, small enough to go at once. */
const BACKLOG = 300
/** What one browser may be behind by. */
const QUEUED = 1000

/** Kept as a *state* rather than as an event: a browser that connects wants the current one, not the last twenty. */
const STATES = new Set(["board", "state", "sessions", "sync", "upgrade", "notifications", "pause"])

export type Payload = Readonly<Record<string, unknown>>

export interface HubEvent {
  id: number
  kind: string
  /** Seconds since the epoch. */
  at: number
  payload: Payload
}

export function encoded({ id, kind, at, payload }: HubEvent): string {
  return `id: ${id}\nevent: ${kind}\ndata: ${JSON.stringify({ kind, at, ...payload })}\n\n`
}

/** What one browser, or one client of a conversation, has still to be sent. */
export class Channel<Event = HubEvent> {
  readonly #waiting: Event[] = []
  #closed = false
  #wake: (() => void) | undefined

  get closed(): boolean {
    return this.#closed
  }

  /** A browser that stopped reading went away: dropping the event beats keeping it for nobody. */
  put(event: Event): void {
    if (this.#closed || this.#waiting.length >= QUEUED) return
    this.#waiting.push(event)
    this.#wake?.()
  }

  /** The next event, or null after `within` milliseconds without one. */
  async next(within: number): Promise<Event | null> {
    if (this.#waiting.length === 0 && !this.#closed) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, within)
        this.#wake = () => {
          clearTimeout(timer)
          resolve()
        }
      })
      this.#wake = undefined
    }
    return this.#waiting.shift() ?? null
  }

  close(): void {
    this.#closed = true
    this.#wake?.()
  }
}

export class Hub {
  readonly #channels = new Set<Channel>()
  readonly #backlog: HubEvent[] = []
  /** The current state of each kind, replayed to whoever connects. */
  readonly #latest = new Map<string, HubEvent>()
  #sequence = 0

  #event(kind: string, payload: Payload): HubEvent {
    return { id: this.#sequence, kind, at: Date.now() / 1000, payload }
  }

  #send(event: HubEvent): void {
    for (const channel of this.#channels) channel.put(event)
  }

  publish(kind: string, payload: Payload = {}): void {
    this.#sequence += 1
    const event = this.#event(kind, payload)
    if (STATES.has(kind)) this.#latest.set(kind, event)
    else {
      this.#backlog.push(event)
      if (this.#backlog.length > BACKLOG) this.#backlog.shift()
    }
    this.#send(event)
  }

  /**
   * The board, kept whole for the next browser, sent as what changed: whole, five hundred
   * tickets weigh a third of a megabyte, for one card. Changes go to no backlog: a browser
   * that missed one is given the board again instead.
   */
  publishBoard(board: Payload, changes: Payload | null = null): void {
    this.#sequence += 1
    const whole = this.#event("board", board)
    this.#latest.set("board", whole)
    this.#send(changes ? this.#event("changes", changes) : whole)
  }

  /**
   * A channel, primed with what this browser has not seen. A first connection (`after` is
   * zero) is given the current states and nothing else. A reconnection gets what came after
   * the last event it saw, the board only if it moved since — or if the browser says
   * (`board`) that what it holds no longer follows from what it was sent.
   */
  subscribe(after = 0, board = false): Channel {
    const states = [...this.#latest.values()].filter(
      (event) => event.kind !== "board" || !after || board || event.id > after,
    )
    const missed = after ? this.#backlog.filter((event) => event.id > after) : []
    const channel = new Channel()
    for (const event of [...states, ...missed].toSorted((one, other) => one.id - other.id)) channel.put(event)
    this.#channels.add(channel)
    return channel
  }

  unsubscribe(channel: Channel): void {
    channel.close()
    this.#channels.delete(channel)
  }

  get watchers(): number {
    return this.#channels.size
  }

  /** End every stream: the console stops. */
  close(): void {
    for (const channel of this.#channels) this.unsubscribe(channel)
  }
}
