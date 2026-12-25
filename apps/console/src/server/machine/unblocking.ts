/**
 * A ticket a page stopped — a CAPTCHA, a sign-in — unblocked by a person on the desktop: the
 * « unblocking » of `machine.py`.
 *
 * Its profile is taken for them, for that ticket, and opened at the page's address. The panel
 * that shows the desktop beside it says it is still open every minute (`keep`). One closed
 * without « I'm done » nor « Cancel » leaves the window on nobody's screen and the sessions
 * waiting for its profile: not heard of for `[machine] unblock_minutes`, it is given back, and
 * the ticket stays blocked. Watched in the console, which opened the window and can close it.
 */

import { desktopAddress } from "@ponos/core/agent"
import type { Hold } from "@ponos/db"

import { NotThere, Refusal } from "../answers.ts"
import type { Asking } from "../asking.ts"
import type { PonosConsole } from "../console.ts"
import { decide, stoppedInBrowser } from "../decisions.ts"
import { fromHere, secondFactor, writeDown } from "./open.ts"
import type { Windows } from "./windows.ts"

/** How often the open panel says so. */
const KEEP_SECONDS = 60

interface PanelsDesk {
  held: () => ReadonlyMap<string, Hold>
  giveBack: Windows["giveBack"]
  /** `[machine] unblock_minutes`, read each time. */
  minutes: () => number
  say: (line: string) => void
}

/** The panels open on a profile, and when each last said so. */
export class Panels {
  readonly #desk: PanelsDesk
  readonly #clock: () => number
  readonly #seen = new Map<string, number>()
  #watching: NodeJS.Timeout | undefined

  constructor(desk: PanelsDesk, clock = () => performance.now() / 1000) {
    this.#desk = desk
    this.#clock = clock
  }

  /** The panel unblocking with that profile is still open. */
  keep(profile: string): void {
    this.#seen.set(profile, this.#clock())
    if (this.#watching) return
    const every = Math.min(KEEP_SECONDS, this.#desk.minutes() * 60) / 2
    this.#watching = setInterval(() => {
      this.lapsed().catch((error: unknown) => this.#desk.say(`machine: the unblocking panels could not be counted: ${String(error)}`))
    }, every * 1000).unref()
  }

  /**
   * Give back the profiles whose panel has gone quiet; their names. Those given back some
   * other way meanwhile, by their window's × or from the Machine page, are only forgotten.
   */
  async lapsed(): Promise<string[]> {
    const { giveBack, held, minutes, say } = this.#desk
    const [holds, quiet] = [held(), minutes()]
    const late: string[] = []
    for (const [name, seen] of this.#seen) {
      const hold = holds.get(name)
      const ours = hold?.holder === "person" && hold.ticket !== ""
      const over = this.#clock() - seen > quiet * 60
      if (ours && over) late.push(name)
      if (!ours || over) this.#seen.delete(name)
    }
    if (this.#seen.size === 0) this.stop()
    for (const name of late) {
      say(`machine: ${name} given back, its panel closed ${quiet} minutes ago`)
      await giveBack(name)
    }
    return late
  }

  stop(): void {
    clearInterval(this.#watching)
    this.#watching = undefined
  }
}

/** Behind the desktop's own locks, since it shows the desktop, and written down as an opening of it. */
export async function unblock(console: PonosConsole, asking: Asking, ticket: string, code: string) {
  fromHere(asking)
  const { config, panels, passes, windows } = console
  if (!desktopAddress(config.machine.desktop)) throw new Refusal(409, "there is no desktop here")
  const { profile, question, reason, url } = stoppedInBrowser(console, ticket)
  if (!Object.hasOwn(config.browsers.profiles, profile)) throw new Refusal(409, `no browser profile is named ${profile}`)
  secondFactor(console, asking, code)
  const who = asking.who()
  const refused = await windows.open(profile, who, { ticket, url })
  if (refused) throw new Refusal(409, refused)
  panels.keep(profile)
  writeDown(console, { door: "desktop", who, address: asking.address(), profile })
  return {
    pass: passes.issue("desktop"),
    profile,
    url,
    reason,
    ask: question?.ask ?? "",
    minutes: config.machine.unblock_minutes,
    keep_seconds: KEEP_SECONDS,
  }
}

/** The profile a person holds for that ticket. */
function heldFor({ holds }: PonosConsole, ticket: string): string {
  const hold = [...holds.all().values()].find((one) => one.holder === "person" && one.ticket === ticket)
  if (!hold) throw new NotThere("nobody holds a browser profile for this ticket any more")
  return hold.profile
}

export function keepUnblocking(console: PonosConsole, ticket: string): void {
  console.panels.keep(heldFor(console, ticket))
}

/** « Cancel »: the window closed and the profile given back; the ticket stays blocked. */
export async function cancelUnblocking(console: PonosConsole, ticket: string): Promise<void> {
  await console.windows.giveBack(heldFor(console, ticket))
}

/**
 * « I'm done, run it again »: the profile given back, and the choice the ticket already
 * offers, with the words that say where it was done, which the next session reads.
 */
export async function doneUnblocking(console: PonosConsole, ticket: string, who: string) {
  const profile = heldFor(console, ticket)
  await console.windows.giveBack(profile)
  return decide(console, ticket, { key: "done-retry", profile, who })
}
