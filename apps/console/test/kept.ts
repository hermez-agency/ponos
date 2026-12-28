/**
 * What an answer keeps from one run to the next, for a snapshot: the ids and the keys it
 * drew are numbered, its own moments are named, its home and its port are left out.
 *
 * These snapshots were written while the Python Ponos still ran beside this one and gave the
 * same answers: they are its contract. One that changes is a change somebody will see —
 * `vitest run -u` once it is meant, and the diff read before it is committed.
 */

import { dirname } from "node:path"

import { expect } from "vitest"

import type { Home } from "./support.ts"

/** An id, a digest or a key, alone or within a sentence. */
const DRAWN =
  /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\b[0-9a-f]{12,64}\b|^[0-9a-f]{8}$|(?<![\w-])[\w-]{43}(?![\w-])|^[\w-]{32}$/g
const MOMENT = /\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:[+-]\d\d:\d\d|Z)?/g
const CLOCK = /\b\d\d:\d\d:\d\d\b/g
/** The day every test lives — see clock.mjs —, in seconds: a number near it is a moment of the run. */
const [FROM, UNTIL] = [Date.UTC(2026, 11, 27) / 1000, Date.UTC(2026, 11, 30) / 1000]

const recent = (seconds: number) => seconds > FROM && seconds < UNTIL

/** `known` is what the boards of the fixtures hold: the same at every run, and left as it is. */
export function keptOf(value: unknown, homes: readonly Home[] = [], known: ReadonlySet<string> = new Set()): unknown {
  const met = new Map<string, string>()
  const named = (found: string) => {
    if (known.has(found)) return found
    if (!met.has(found)) met.set(found, `DRAWN-${met.size + 1}`)
    return met.get(found) ?? found
  }
  const text = (said: string): string =>
    homes
      .reduce((left, { state }) => left.replaceAll(dirname(dirname(state)), "HOME"), said)
      .replace(MOMENT, (found) => (recent(Date.parse(found.replace(" ", "T")) / 1000) ? "MOMENT" : found))
      .replace(CLOCK, (found, at: number, whole: string) => (/\d{4}-\d\d-\d\d[T ]$/.test(whole.slice(0, at)) ? found : "CLOCK"))
      .replace(DRAWN, named)
  const look = (one: unknown, key = ""): unknown => {
    if (typeof one === "string") return text(one)
    if (typeof one === "number") return recent(one) || recent(one / 1000) || recent(one / 1e9) ? "MOMENT" : key === "seconds" ? "SECONDS" : one
    if (one instanceof Uint8Array) return `${one.length} bytes`
    if (Array.isArray(one)) return one.map((each) => look(each))
    if (typeof one !== "object" || one === null) return one
    return Object.fromEntries(Object.entries(one).map(([name, each]) => [text(name), look(each, name)]))
  }
  return look(value)
}

export function expectKept(value: unknown, about: string, homes?: readonly Home[], known?: ReadonlySet<string>): void {
  expect.soft(keptOf(value, homes, known)).toMatchSnapshot(String(keptOf(about, homes, known)))
}
