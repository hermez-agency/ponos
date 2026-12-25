/**
 * How many times an address got the console's door wrong, and how long it waits —
 * `web/attempts.py`.
 *
 * An attempt is counted when it is let in, and forgiven when it turns out right: of twenty
 * guesses sent at once, one is checked and the nineteen others are told to come back later
 * without being looked at. Each failure doubles the wait; the tenth locks the address out
 * for a quarter of an hour. In memory: a restart is not something a guesser can ask for.
 *
 * **An address is the peer's**, unless the peer is a proxy somebody declared, the only one
 * believed about whom it relays. Being on a private network is not enough: a neighbouring
 * container could announce a new address with every guess and never wait. An IPv6 address
 * counts by its /64: one machine is given a whole one.
 */

import { BlockList, isIP } from "node:net"

import { trim } from "@ponos/core"
import { network } from "@ponos/core/agent"

/** The tenth failure in a row is not somebody who forgot. */
const LOCK_AFTER = 10
const LOCK_SECONDS = 15 * 60
/** The longest wait before the lock: a person who mistyped five times waits this. */
const LONGEST_WAIT = 30
/** Past this many addresses, the forgotten ones are swept out before the next. */
const SWEEP_ABOVE = 4096

/** Seconds, from anywhere: only their difference is read. */
export type Clock = () => number
const uptime: Clock = () => performance.now() / 1000

/** Seconds to wait after that many failures in a row: 1, 2, 4… then the lock. */
export function waitAfter(failures: number): number {
  if (failures <= 0) return 0
  return failures >= LOCK_AFTER ? LOCK_SECONDS : Math.min(2 ** (failures - 1), LONGEST_WAIT)
}

function unmapped(address: string): string {
  return /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1] ?? address
}

function believed(trusted: readonly string[], address: string): boolean {
  const proxies = new BlockList()
  for (const written of trusted) {
    const [net = "", kept] = (network(trim(written)) ?? "").split("/")
    // An entry that is neither an address nor a network is trusted with nothing.
    if (isIP(net)) proxies.addSubnet(net, Number(kept), isIP(net) === 6 ? "ipv6" : "ipv4")
  }
  return proxies.check(address, isIP(address) === 6 ? "ipv6" : "ipv4")
}

/** The peer, or who a declared proxy says it relays: "" when it says so and names nobody. */
export function relayedBy(peer: string, forwarded: string, trusted: readonly string[]): string {
  const direct = unmapped(peer)
  if (!isIP(direct)) return peer
  if (!forwarded || !believed(trusted, direct)) return direct
  return unmapped(trim(forwarded.split(",").at(-1) ?? ""))
}

/** Who is knocking, as the attempts count it. */
export function addressOf(peer: string, forwarded: string, trusted: readonly string[]): string {
  const address = relayedBy(peer, forwarded, trusted) || peer
  if (isIP(address) !== 6) return address
  return network(`${address.split("%")[0]}/64`) ?? address
}

interface Record {
  failures: number
  /** Nothing more is checked from this address before then. */
  until: number
  last: number
}

/** The count, per address, of the console's sign-in, token and code. */
export class Attempts {
  readonly #clock: Clock
  readonly #records = new Map<string, Record>()

  constructor(clock = uptime) {
    this.#clock = clock
  }

  /** What an address is held to, a quiet one being forgotten. */
  #current(key: string, now: number): Record | undefined {
    const record = this.#records.get(key)
    if (record && record.until <= now && now - record.last > LOCK_SECONDS) {
      this.#records.delete(key)
      return undefined
    }
    return record
  }

  /** Seconds before anything from `key` is checked again; 0 when it may try. */
  waiting(key: string): number {
    const now = this.#clock()
    return Math.max(0, (this.#current(key, now)?.until ?? now) - now)
  }

  /**
   * Let one attempt through, counted as failed until `forgive` says otherwise: 0 when it may
   * be checked, else the seconds left to wait. What is refused unseen is not counted.
   */
  admit(key: string): number {
    if (this.#records.size > SWEEP_ABOVE) {
      const now = this.#clock()
      for (const known of this.#records.keys()) this.#current(known, now)
    }
    const wait = this.waiting(key)
    if (wait === 0) this.failed(key)
    return wait
  }

  /** One more failure from `key`, for a check that was made without `admit`. */
  failed(key: string): void {
    const now = this.#clock()
    const failures = (this.#current(key, now)?.failures ?? 0) + 1
    this.#records.set(key, { failures, until: now + waitAfter(failures), last: now })
  }

  /** `key` got it right: whatever it got wrong before is forgotten. */
  forgive(key: string): void {
    this.#records.delete(key)
  }
}

/**
 * So many uses of an open door per address in a window. `/oauth/register` never fails, so
 * failures do not slow it, and it writes a row each time.
 */
export class Quota {
  readonly #allowed: number
  readonly #seconds: number
  readonly #clock: Clock
  readonly #windows = new Map<string, { used: number; ends: number }>()

  constructor(allowed: number, seconds: number, clock = uptime) {
    this.#allowed = allowed
    this.#seconds = seconds
    this.#clock = clock
  }

  /** Count one use from `key`: 0 when it may go on, else the seconds left to wait. */
  take(key: string): number {
    const now = this.#clock()
    if (this.#windows.size > SWEEP_ABOVE) {
      for (const [known, { ends }] of this.#windows) if (ends <= now) this.#windows.delete(known)
    }
    const open = this.#windows.get(key)
    const { used, ends } = open && open.ends > now ? open : { used: 0, ends: now + this.#seconds }
    if (used >= this.#allowed) return ends - now
    this.#windows.set(key, { used: used + 1, ends })
    return 0
  }
}
