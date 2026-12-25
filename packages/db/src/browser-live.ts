/**
 * Seeing Ponos's browser live, and acting in it — the live view of `browser.py`.
 *
 * Files, because the browser is a session's process and the console another: one that runs
 * writes what it shows into `<id>.png` beside `<id>.json`, and reads what the console sends
 * from `<id>.in`, one JSON line per action. That is also how a person finishes a sign-in a
 * second factor stopped.
 */

import { closeSync, existsSync, readdirSync, readFileSync, statSync, utimesSync, writeSync } from "node:fs"
import { basename, join } from "node:path"

import { Invalid } from "@ponos/core"

import { browserRoot, profileSlug } from "./browser-state.ts"
import { errorCode, openPrivate, privateDir } from "./disk.ts"
import { NotFound } from "./errors.ts"

/** A browser that has not written its screen for this long, in seconds, is gone or stuck. */
const LIVE_FRESH = 120

const ACTIONS = ["click", "type", "press", "goto", "scroll", "close"] as const
export interface BrowserAction {
  /** One of `ACTIONS`: anything else is refused as it is sent. */
  action: string
  x?: number
  y?: number
  text?: string
  key?: string
  url?: string
}

/** What a browser says of itself. */
export interface LiveBrowser {
  project: string
  ticket: string
  url: string
  title: string
  at: string
  pid: number
  person: boolean
  /** The second factor it stopped at, "" for none. */
  waiting: string
}

/** An identifier that is a file name, and nothing else. */
export function liveId(text: string): string {
  const name = text.replace(/[^A-Za-z0-9_.-]+/g, "-").slice(0, 120)
  return name.replace(/^[.-]+|[.-]+$/g, "") || "browser"
}

export const personId = (project: string): string => `person-${profileSlug(project)}`

export const liveDir = (state: string): string => join(browserRoot(state), "live")

function isAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return errorCode(error) === "EPERM"
  }
}

/** The browsers running now, freshest first. */
export function liveBrowsers(state: string): (LiveBrowser & { id: string })[] {
  let names: string[]
  try {
    names = readdirSync(liveDir(state)).filter((name) => name.endsWith(".json") && !name.startsWith("."))
  } catch {
    return []
  }
  const found = names.flatMap((name) => {
    const path = join(liveDir(state), name)
    try {
      const said = JSON.parse(readFileSync(path, "utf8")) as LiveBrowser
      const fresh = Date.now() - statSync(path).mtimeMs <= LIVE_FRESH * 1000
      return fresh && isAlive(said.pid) ? [{ ...said, id: basename(name, ".json") }] : []
    } catch {
      return [] // half gone: it closed under us
    }
  })
  return found.toSorted((one, other) => (one.at < other.at ? 1 : -1))
}

/** The last screen a browser wrote, null for none; it is told somebody is looking. */
export function liveScreen(state: string, identifier: string): string | null {
  const path = join(liveDir(state), `${liveId(identifier)}.png`)
  if (!existsSync(path)) return null
  const watched = path.replace(/png$/, "watch")
  try {
    closeSync(openPrivate(watched, "a"))
    utimesSync(watched, new Date(), new Date())
  } catch {
    // The screen is worth showing all the same.
  }
  return path
}

/** Hand a live browser one action: it plays it at its next breath. */
export function sendToBrowser(state: string, identifier: string, action: BrowserAction): void {
  if (!ACTIONS.some((one) => one === action.action)) throw new Invalid(`an action is one of ${ACTIONS.join(", ")}`)
  const id = liveId(identifier)
  const folder = liveDir(state)
  if (!existsSync(join(folder, `${id}.json`))) throw new NotFound("no such browser")
  const descriptor = openPrivate(join(privateDir(folder), `${id}.in`), "a")
  try {
    writeSync(descriptor, `${JSON.stringify(action)}\n`)
  } finally {
    closeSync(descriptor)
  }
}
