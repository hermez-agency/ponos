/**
 * What an answer keeps from one run to the next, for a snapshot: the ids and the keys it
 * drew are numbered, its own moments are named, its home and its port are left out.
 *
 * These snapshots were written while the Ponos of before 2.0, in Python, still ran beside this
 * one and gave the same answers: they are its contract. One that changes is a change somebody will see —
 * `vitest run -u` once it is meant, and the diff read before it is committed.
 */

import { dirname } from "node:path"

import { expect } from "vitest"

import type { Home } from "./support.ts"

/** An id, a digest or a key, alone or within a sentence. */
const DRAWN =
  /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\b[0-9a-f]{12,64}\b|^[0-9a-f]{8}$|(?<![\w-])[\w-]{43}(?![\w-])|(?<![\w-])[\w-]{87}(?![\w-])|(?<="(?:short": |id":)")[0-9a-f]{8}(?=")|^[\w-]{32}$|(?<=[=/.])[\w-]{32}(?![\w-])/g
const MOMENT = /\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:[+-]\d\d:\d\d|Z)?/g
/** A checkout says its commit after the number no package has. */
const VERSION = /(?<![.\d])0\.0\.0(\+[0-9a-f]{7,})?(?![.\d])/g
/** The port a stand-in was given by the system. */
const PORT = /(?<=127\.0\.0\.1:)[3-6]\d{4}\b/g
const CLOCK = /\b\d\d:\d\d:\d\d\b/g
/** The day every test lives — see clock.mjs —, in seconds: a number near it is a moment of the run. */
const [FROM, UNTIL] = [Date.UTC(2026, 11, 27) / 1000, Date.UTC(2026, 11, 30) / 1000]

/**
 * What clock.mjs does not move: the date of a file, and the stamp of a page (`preciseStamp`), say the
 * day it really is. Only since this process started, a second being what a file's date is cut to: any
 * wider, and a date a snapshot does hold would be taken for one of them the day it comes.
 */
const real = () => (performance.timeOrigin + performance.now()) / 1000
const BEGAN = performance.timeOrigin / 1000 - 1

const recent = (seconds: number) => (seconds > FROM && seconds < UNTIL) || (seconds >= BEGAN && seconds <= real())

/**
 * Written while the tests ran, by a clock `clock.mjs` does not move: the board's, which reads `performance`, and
 * that of the files. To the second at least, which no date of the fixtures is.
 */
const stamped = (found: string) => {
  const since = Date.parse(found.replace(" ", "T")) - performance.timeOrigin
  return /:\d\d:\d\d/.test(found) && since > -60_000 && since < performance.now() + 1000
}

/** `known` is what the boards of the fixtures hold: the same at every run, and left as it is. */
export function keptOf(value: unknown, homes: readonly Home[] = [], known: ReadonlySet<string> = new Set()): unknown {
  const met = new Map<string, string>()
  const named = (found: string) => {
    if (known.has(found)) return found
    if (!met.has(found)) met.set(found, `DRAWN-${met.size + 1}`)
    return met.get(found) ?? found
  }
  const roots = homes.map(({ state }) => dirname(dirname(state)))
  const places = [...roots.flatMap((at) => [[at, "HOME"], [encodeURIComponent(at), "HOME"]]), ...roots.map((at) => [dirname(at), "ABOVE"])]
  const text = (said: string): string =>
    places
      .reduce((left, [at = "", name = ""]) => left.replaceAll(at, name), said)
      .replace(VERSION, "VERSION")
      .replace(PORT, "PORT")
      .replace(MOMENT, (found) => (recent(Date.parse(found.replace(" ", "T")) / 1000) || stamped(found) ? "MOMENT" : found))
      .replace(/(?<="seconds":|^ +"seconds": )[\d.]+/gm, "SECONDS")
      .replace(CLOCK, (found, at: number, whole: string) => (/\d{4}-\d\d-\d\d[T ]$/.test(whole.slice(0, at)) ? found : "CLOCK"))
      .replace(DRAWN, named)
  const look = (one: unknown, key = ""): unknown => {
    if (typeof one === "string") return text(one)
    if (typeof one === "number") return recent(one) || recent(one / 1000) || recent(one / 1e9) ? "MOMENT" : key === "seconds" || (key === "paused" && one > 0) ? "SECONDS" : one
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
