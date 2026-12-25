import { Voice } from "@ponos/core"
import { createTicket, recordOutcome } from "@ponos/db"
import { expect, test } from "vitest"

import { composeDigest, countOutcomes, type DigestDesk, periodDue, periodOver, sendDigest } from "../src/digest.ts"
import { python } from "./python.ts"
import { machine } from "./support.ts"
import { running } from "./run-support.ts"

const WEEKLY = { digest: "weekly", digest_day: "monday", digest_hour: 9 }
const DAILY = { ...WEEKLY, digest: "daily" }
/** On this machine's clock; the 26th of October 2026 is a Monday, the 25th changes the hour in Europe. */
const on = (month: number, day: number, hour = 9, minute = 0) => new Date(2026, month - 1, day, hour, minute)

const WEEK = [
  { id: "a1", status: "done", project: "Ponos", pull_request: "u1", cost_usd: 2.5 },
  { id: "a1", status: "done", project: "Ponos", pull_request: "u1", merged: "u1", cost_usd: 0 },
  { id: "b2", status: "done", project: "Ponos", pull_request: "u2", cost_usd: 1.5 },
  { id: "c3", status: "done", project: "Leadz", kind: "document", cost_usd: 4 },
  { id: "d4", status: "blocked", project: "", code: "access.credentials" },
  { id: "e5", status: "failed", project: "Leadz", reason: "No answer from the session" },
]

test("the periods and the message are the Python's, on the same week", () => {
  const moments = [on(11, 2, 9, 30), on(11, 2, 8), on(11, 4, 15), on(10, 26), on(10, 25, 12), on(11, 1, 23, 59)]
  const settings = [WEEKLY, DAILY, { ...WEEKLY, digest: "off" }, { ...WEEKLY, digest_day: "sunday", digest_hour: 0 }]
  const periods = settings.flatMap((one) => moments.map((now) => ({ settings: one, now })))
  const [start, end] = [on(10, 26), on(11, 2)]
  const many = Array.from({ length: 17 }, (_, index) => ({ project: index % 2 ? "Ponos" : "", title: `T${index}`, url: `http://c/${index}` }))
  const cases = [
    { entries: WEEK, waiting: many.slice(0, 2), weekly: true, language: "en" },
    { entries: WEEK, waiting: [], weekly: false, language: "fr" },
    { entries: [], waiting: many, weekly: true, language: "fr" },
    { entries: [], waiting: [], weekly: true, language: "en" },
  ]
  const theirs = python("digests", {
    periods,
    texts: cases.map((one) => ({ ...one, start, end, waiting: one.waiting.map(Object.values) })),
  }) as { periods: unknown[][]; texts: string[] }
  const ours = periods.map(({ now, settings: one }) => {
    const period = periodOver(one, now)
    return [period && period.end.getTime() / 1000, period && period.start.getTime() / 1000, periodDue(one, now) !== null]
  })
  const said = theirs.periods.map(([key, ...rest]) => [typeof key === "string" ? Date.parse(key.slice(key.indexOf(":") + 1)) / 1000 : null, ...rest])
  expect(ours).toEqual(said)
  const texts = cases.map(({ entries, language, waiting, weekly }) =>
    composeDigest(new Voice(language), countOutcomes(entries), waiting, { start, end, weekly }),
  )
  expect(texts).toEqual(theirs.texts)
})

const FILE = '[runner]\nlanguage = "en"\n[notify]\ndigest = "weekly"\n[notify.telegram]\nchat = "42"\n'

const projectOf: DigestDesk["projectOf"] = () =>
  Promise.resolve({ name: "Ponos", path: null, page_id: "", github: "", brief: "", note: "", cloned: "" })

/** A run whose channels take what they are sent, or refuse it. */
function telling(text = FILE) {
  const desk = running(machine(), { text, secrets: { PONOS_TELEGRAM_TOKEN: "1:a" } })
  const channel = { taking: true }
  const send = (message: string) => Promise.resolve(channel.taking ? desk.sent.push(message) : 0)
  const told: DigestDesk = { ...desk, outward: { ...desk.outward, send }, projectOf }
  return { channel, desk: told, sent: desk.sent }
}

test("a period is sent once however many looks meet it, and again when no channel took it", async () => {
  const { channel, desk, sent } = telling()
  recordOutcome(desk.board, { ...WEEK[0], at: on(10, 27).toISOString() })
  createTicket(desk.board, "Le header", { status: "review" })
  const now = on(11, 2, 9, 40)
  channel.taking = false
  expect(await sendDigest(desk, { now })).toBe(false)
  channel.taking = true
  expect([await sendDigest(desk, { now }), await sendDigest(desk, { now: on(11, 2, 12) })]).toEqual([true, false])
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain("Delivered: 1")
  expect(sent[0]).toContain("  · Ponos — Le header\n    ")
})

test("nothing without a channel, with the digest off, or once it is stale; one asked for is always sent", async () => {
  const now = on(11, 2, 10)
  expect(await sendDigest(telling('[notify]\ndigest = "weekly"\n').desk, { now })).toBe(false)
  expect(await sendDigest(telling(FILE.replace("weekly", "off")).desk, { now })).toBe(false)
  const { desk } = telling()
  expect(await sendDigest(desk, { now: on(11, 4) })).toBe(false)
  expect([await sendDigest(desk, { asked: true, now }), await sendDigest(desk, { asked: true, now })]).toEqual([true, true])
})
