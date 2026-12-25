/**
 * What confirming a door gives back, for its WebSocket: one door, once, within a minute.
 *
 * A WebSocket is not covered by the guard's header — a browser opens one from any page, the
 * cookie attached — so the pass, with the `Origin`, is what tells the console's page from
 * another site's.
 */

import { randomBytes } from "node:crypto"

export const DOORS = ["desktop", "terminal"] as const
export type Door = (typeof DOORS)[number]

const PASS_SECONDS = 60
const uptime = () => performance.now() / 1000

export class Passes {
  readonly #given = new Map<string, { door: Door; until: number }>()
  readonly #clock: () => number

  constructor(clock = uptime) {
    this.#clock = clock
  }

  issue(door: Door): string {
    const now = this.#clock()
    for (const [value, { until }] of this.#given) if (until <= now) this.#given.delete(value)
    const value = randomBytes(24).toString("base64url")
    this.#given.set(value, { door, until: now + PASS_SECONDS })
    return value
  }

  /** Whether it opens that door. Spent whatever the answer: a pass shown at the wrong door is no more. */
  redeem(value: string, door: Door): boolean {
    const given = this.#given.get(value)
    this.#given.delete(value)
    return given !== undefined && given.until >= this.#clock() && given.door === door
  }
}
