/** What a channel remembers from one look to the next, in `channels.json` — the Python's own file. */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { privateDir, stateDir, writeAtomic } from "@ponos/db"

/** A question the runner sent, kept so that its answer can find its way. */
export interface Ask {
  ref: string
  ticket: string
  title: string
  at: string
}

export interface Remembered {
  asks: Ask[]
  /** How far the channel was read. */
  cursor: string
  listening: boolean
  /** What it last failed on, "" once it reads again. */
  error: string
  /** Slack's ids, by the name typed in the configuration. */
  ids: Record<string, string>
}

type Table = Record<string, unknown>
const table = (value: unknown): Table =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Table) : {}
const text = (value: unknown): string => (typeof value === "string" ? value : "")

const path = (): string => join(privateDir(stateDir()), "channels.json")

function everything(): Table {
  try {
    return table(JSON.parse(readFileSync(path(), "utf8")))
  } catch {
    // A cursor lost is a handful of messages read twice, not a broken run.
    return {}
  }
}

export function remembered(name: string): Remembered {
  const { asks, cursor, error, ids, listening } = table(everything()[name])
  return {
    asks: (Array.isArray(asks) ? asks : []).map(table).map((ask) => ({
      ref: text(ask["ref"]),
      ticket: text(ask["ticket"]),
      title: text(ask["title"]),
      at: text(ask["at"]),
    })),
    cursor: text(cursor),
    listening: listening === true,
    error: text(error),
    ids: Object.fromEntries(Object.entries(table(ids)).map(([one, id]) => [one, text(id)])),
  }
}

export function remember(name: string, changes: Partial<Remembered>): void {
  const kept = everything()
  try {
    writeAtomic(path(), JSON.stringify({ ...kept, [name]: { ...table(kept[name]), ...changes } }, null, 2))
  } catch {
    // Read again next time: worse than remembered, better than stopped.
  }
}

/**
 * Whether `error`, "" once the channel reads again, is not what it last said: a channel that
 * cannot be read is the same one every ten seconds, and is said once.
 */
export function isNews(name: string, error: string): boolean {
  if (remembered(name).error === error) return false
  remember(name, { error })
  return true
}
