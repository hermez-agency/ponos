/**
 * What Ponos's own browser keeps from one session to the next — the profiles of `browser.py`.
 *
 * **One profile per project, one context per session.** Two processes cannot open one Chromium
 * folder, and two tickets of a project may run side by side: so what is kept is Playwright's
 * *storage state* — cookies and local storage, one private JSON file per project — and every
 * session starts from it. What one leaves is merged back under a lock, cookie by cookie: a
 * sign-in done by one is there for the next, and two that end together lose nothing.
 */

import { readdirSync, readFileSync, statSync, unlinkSync } from "node:fs"
import { basename, join } from "node:path"

import { errorCode, privateDir, writeAtomic } from "./disk.ts"
import { locked } from "./lock.ts"

/** As Playwright writes it; what is not read here is kept as it came. */
export interface Cookie {
  name: string
  domain: string
  path: string
  expires?: number
}
export interface Origin {
  origin: string
}
export interface StorageState<C extends Cookie = Cookie, O extends Origin = Origin> {
  cookies: C[]
  origins: O[]
}

export const cookieKey = ({ domain, name, path }: Cookie): string => [name, domain, path].join("|")

/** `fresh` over `kept`; `dropped` are the cookies the session saw and no longer has: signed out. */
export function mergeStates<C extends Cookie, O extends Origin>(
  kept: StorageState<C, O> | null,
  fresh: StorageState<C, O>,
  dropped: ReadonlySet<string> = new Set(),
): StorageState<C, O> {
  const cookies = new Map((kept?.cookies ?? []).filter((one) => !dropped.has(cookieKey(one))).map((one) => [cookieKey(one), one]))
  for (const cookie of fresh.cookies) cookies.set(cookieKey(cookie), cookie)
  const origins = new Map((kept?.origins ?? []).map((one) => [one.origin, one]))
  for (const origin of fresh.origins) origins.set(origin.origin, origin)
  return { cookies: [...cookies.values()], origins: [...origins.values()] }
}

/** The domains a profile holds cookies for, without their leading dot. */
export function sitesOf(held: StorageState | null, now = Date.now() / 1000): string[] {
  const living = (held?.cookies ?? []).filter(({ domain, expires = -1 }) => domain && (expires === -1 || expires > now))
  return [...new Set(living.map(({ domain }) => domain.replace(/^\.+/, "")))].toSorted()
}

/** A project's name as a file name. */
export function profileSlug(project: string): string {
  const made = project.trim().toLowerCase().replaceAll("ß", "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  return made.slice(0, 80) || "no-project"
}

/** Where Ponos's browser keeps everything, under the state directory. */
export const browserRoot = (state: string): string => join(state, "browser")

export class BrowserProfiles {
  readonly #folder: string

  constructor(state: string) {
    this.#folder = join(browserRoot(state), "profiles")
  }

  path(project: string): string {
    return join(this.#folder, `${profileSlug(project)}.json`)
  }

  /** The project's storage state, null for a profile never used. */
  load(project: string): StorageState | null {
    return read(this.path(project))
  }

  /** Merge what a browser holds now into the project's profile, under its lock. */
  save(project: string, fresh: StorageState, dropped?: ReadonlySet<string>): void {
    this.#alone(project, () => writeAtomic(this.path(project), JSON.stringify(mergeStates(this.load(project), fresh, dropped))))
  }

  /** Forget everything a project's browser kept, every site signed out; whether there was any. */
  reset(project: string): boolean {
    return this.#alone(project, () => {
      try {
        unlinkSync(this.path(project))
        return true
      } catch (error) {
        if (errorCode(error) === "ENOENT") return false
        throw error
      }
    })
  }

  /** Every profile kept: its file's name, its sites, when it changed. */
  all(): { slug: string; sites: string[]; updated: string }[] {
    let names: string[]
    try {
      names = readdirSync(this.#folder).filter((name) => name.endsWith(".json") && !name.startsWith("."))
    } catch {
      return []
    }
    return names.toSorted().map((name) => {
      const path = join(this.#folder, name)
      const changed = statSync(path, { throwIfNoEntry: false })?.mtime ?? new Date(0)
      return { slug: basename(name, ".json"), sites: sitesOf(read(path)), updated: localMoment(changed) }
    })
  }

  #alone<T>(project: string, work: () => T): T {
    return locked(join(privateDir(this.#folder), `.${profileSlug(project)}.lock`), work)
  }
}

const two = (value: number): string => String(value).padStart(2, "0")

/** This machine's own time, to the second, as the browser's files have always said it. */
export function localMoment(moment: Date): string {
  const day = [moment.getFullYear(), two(moment.getMonth() + 1), two(moment.getDate())].join("-")
  return `${day}T${[moment.getHours(), moment.getMinutes(), moment.getSeconds()].map(two).join(":")}`
}

function read(path: string): StorageState | null {
  try {
    const held: unknown = JSON.parse(readFileSync(path, "utf8"))
    if (typeof held !== "object" || held === null || Array.isArray(held)) return null
    const { cookies, origins } = held as Partial<StorageState>
    return { cookies: cookies ?? [], origins: origins ?? [] }
  } catch {
    return null
  }
}
