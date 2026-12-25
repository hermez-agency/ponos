/**
 * The browser profiles as resources: one user at a time each, a session or a person — the
 * holds of `profiles.py`.
 *
 * **One at a time, because Chromium says so.** It locks its folder: a second one on the same
 * profile is refused at once, and a session that meets that fails in the middle of its work.
 * So a profile is taken before the session starts, in `ponos.db` rather than in memory: the
 * console, which opens one for a person, is another process.
 *
 * **All of them or none**, in one transaction: a ticket that needs two never holds one while
 * it waits for the other.
 *
 * **A short temporary folder each**, never the session's TMPDIR: Chromium and Playwright put
 * their sockets in it, a socket's path is 107 characters at most, and a session's folder alone
 * takes 65. It lives as long as the profile is held.
 */

import { createHash } from "node:crypto"
import { lstatSync, mkdirSync, rmSync } from "node:fs"
import { join } from "node:path"

import { and, eq, type SQL } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { errorCode, tighten } from "./disk.ts"
import { quietly } from "./errors.ts"
import { browserHolds } from "./schema.ts"

/** The shortest place there is, whatever this process's own TMPDIR. */
const SHORT_ROOT = "/tmp"
const LONGEST_NAME = 32

/** A profile taken, and by whom: a ticket's session, or a person at the console. */
export interface Hold {
  profile: string
  holder: string
  /** The ticket whose session it is — or the one a person took it for. */
  ticket: string
  who: string
  since: string
}

const digest = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 8)

export class BrowserHolds {
  readonly #board: Database
  readonly #state: string

  constructor(board: Database, state: string) {
    this.#board = board
    this.#state = state
  }

  /**
   * Take every profile of `names` for a ticket's session — or for a person, with `who`. Those
   * somebody else holds, empty when they were taken. One this holder already has is its own
   * still, the ticket a person says last being the one written.
   */
  take(names: readonly string[], { ticket = "", who = "" }: { ticket?: string; who?: string } = {}): string[] {
    const holder = who ? "person" : "session"
    const mine = (hold: Hold) => hold.holder === holder && hold.who === who && (holder === "person" || hold.ticket === ticket)
    // Nothing can say the profile is free: the ticket waits, rather than meet a Chromium that refuses it.
    return quietly([...names], () =>
      this.#board.write((orm) => {
        const taken = new Map(orm.select().from(browserHolds).all().map((hold) => [hold.profile, hold]))
        const busy = names.filter((name) => {
          const hold = taken.get(name)
          return hold !== undefined && !mine(hold)
        })
        if (busy.length > 0) return busy
        for (const profile of names) {
          if (taken.has(profile)) orm.update(browserHolds).set({ ticket }).where(eq(browserHolds.profile, profile)).run()
          else orm.insert(browserHolds).values({ profile, holder, ticket, who, since: stamp() }).run()
        }
        return []
      }),
    )
  }

  /** Give back what a ticket's session holds, never what a person does for it; the names given back. */
  releaseTicket(ticket: string): string[] {
    return ticket ? this.#release(and(eq(browserHolds.ticket, ticket), eq(browserHolds.holder, "session"))) : []
  }

  /** Give one profile back, whoever holds it. */
  releaseProfile(profile: string): string[] {
    return profile ? this.#release(eq(browserHolds.profile, profile)) : []
  }

  /** Never throws: a profile that could not be given back is the sweep's to find. */
  #release(which: SQL | undefined): string[] {
    return quietly([], () =>
      this.#board.write((orm) => {
        const names = orm.select({ name: browserHolds.profile }).from(browserHolds).where(which).all().map(({ name }) => name)
        // First, while nobody else can take the profile and make it again.
        for (const name of names) this.dropShortTmp(name)
        orm.delete(browserHolds).where(which).run()
        return names
      }),
    )
  }

  /** Every profile taken right now, by name. */
  all(): Map<string, Hold> {
    return quietly(new Map(), () =>
      this.#board.read((orm) => new Map(orm.select().from(browserHolds).all().map((hold) => [hold.profile, hold]))),
    )
  }

  /** The profiles a ticket's session holds, not those a person holds for it. */
  heldBy(ticket: string): string[] {
    const mine = [...this.all().values()].filter((hold) => hold.holder === "session" && hold.ticket === ticket)
    return mine.map(({ profile }) => profile).toSorted()
  }

  /**
   * Give back the sessions' holds whose ticket none of `alive` is: what a daemon killed or a
   * machine restarted left. A person's is not the daemon's to end.
   */
  sweep(alive: ReadonlySet<string>): string[] {
    const stale = [...this.all().values()].filter(({ holder, ticket }) => holder === "session" && !alive.has(ticket))
    return [...new Set(stale.map(({ ticket }) => ticket))].flatMap((ticket) => this.releaseTicket(ticket))
  }

  // -- the temporary folders -----------------------------------------------------------

  /** Named after this installation's state too: two with a `default` profile do not share one. */
  shortTmp(name: string): string {
    const short = name.length > LONGEST_NAME ? `${name.slice(0, 23)}-${digest(name)}` : name
    return join(SHORT_ROOT, `ponos-${digest(this.#state)}-${short}`)
  }

  /**
   * Make it, and say it as the environment of what runs there. `/tmp` is everybody's: a link or
   * a folder another account left at that name is refused rather than written into.
   */
  makeShortTmp(name: string): Record<string, string> {
    const folder = this.shortTmp(name)
    try {
      mkdirSync(folder, { mode: 0o700 })
    } catch (error) {
      if (errorCode(error) !== "EEXIST") throw error
    }
    const found = lstatSync(folder)
    if (!found.isDirectory() || found.uid !== process.getuid?.()) {
      throw Object.assign(new Error(`${folder} is not this account's folder: remove it`), { code: "EPERM" })
    }
    tighten(folder)
    return this.shortEnvironment(name)
  }

  /** `TMPDIR` for Chromium, `PWTEST_SOCKETS_DIR` for Playwright, which has its own idea of it. */
  shortEnvironment(name: string): Record<string, string> {
    const folder = this.shortTmp(name)
    return { TMPDIR: folder, PWTEST_SOCKETS_DIR: folder }
  }

  dropShortTmp(name: string): void {
    try {
      rmSync(this.shortTmp(name), { recursive: true, force: true })
    } catch {
      // Not ours, or still being written in: it is made again, or refused, at the next hold.
    }
  }
}
