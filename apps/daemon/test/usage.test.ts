/** What the subscription has left: the endpoint, the cache of the CLI, and what nobody knows. */

import { join } from "node:path"

import { Http } from "@ponos/core/agent"
import { expect, test } from "vitest"

import { SubscriptionUsage } from "../src/usage.ts"
import { machine, write } from "./support.ts"

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const windows = (session: number, week = 0, hours = 2) => ({
  five_hour: { utilization: session, resets_at: inHours(hours) },
  seven_day: { utilization: week, resets_at: inHours(hours) },
})

interface Scene {
  /** What the endpoint answers, and with which status. */
  answers?: [body: unknown, status?: number]
  /** What the CLI kept, and how long ago, in seconds. */
  cached?: [windows: unknown, age: number]
  signedIn?: boolean
  expired?: boolean
}

function scene({ answers = ["", 500], cached, signedIn = true, expired = false }: Scene) {
  const on = machine()
  const asked: Request[] = []
  if (cached) {
    const kept = { cachedUsageUtilization: { utilization: cached[0], fetchedAtMs: Date.now() - cached[1] * 1000 } }
    write(on.root, { ".claude.json": JSON.stringify(kept) })
  }
  const expiresAt = Date.now() + (expired ? -1 : 1) * 3_600_000
  if (signedIn) write(join(on.root, ".claude"), { ".credentials.json": JSON.stringify({ claudeAiOauth: { accessToken: "tok", expiresAt } }) })
  const http = new Http({
    fetch: (request) => {
      asked.push(request)
      return Promise.resolve(new Response(JSON.stringify(answers[0]), { status: answers[1] ?? 200 }))
    },
  })
  return { asked, usage: new SubscriptionUsage(http) }
}

test("the subscription is asked itself, once for the reads that follow", async () => {
  const { asked, usage } = scene({ answers: [windows(42, 16)] })
  const both = await Promise.all([usage.used(), usage.used()])
  expect(both.map((one) => one?.percent)).toEqual([42, 42])
  await usage.used()
  expect(asked).toHaveLength(1)
  expect(asked[0]?.headers.get("authorization")).toBe("Bearer tok")
})

test.each([
  ["the session", windows(97, 20), 97],
  ["the week", windows(3, 88), 88],
  ["neither, once both have rolled over", windows(99, 99, -2), 0],
])("the most constraining window counts: %s", async (_, said, percent) => {
  expect((await scene({ answers: [said] }).usage.used())?.percent).toBe(percent)
})

test("a failed read, a shape that changed or an old cache is unknown, and never zero", async () => {
  expect(await scene({ answers: ["no", 401] }).usage.used()).toBeNull()
  expect(await scene({ answers: [{ five_hour: null, seven_day: "?" }] }).usage.used()).toBeNull()
  const old = scene({ cached: [windows(97), 16 * 60] }).usage
  expect(await old.used()).toBeNull()
  expect(old.lastRead()).toBeGreaterThan(0)
  expect((await scene({ cached: [windows(97), 14 * 60] }).usage.used())?.percent).toBe(97)
})

test.each([
  ["there is none", { signedIn: false }, false],
  ["it has expired", { expired: true }, true],
])("no token is sent when %s", async (_, given, expired) => {
  const { asked, usage } = scene({ ...given, answers: [windows(1)] })
  expect([await usage.used(), usage.tokenExpired(), asked]).toEqual([null, expired, []])
})
