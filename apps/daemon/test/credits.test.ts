import { networkAttempts, StoreError, type TicketRecord } from "@ponos/db"
import { describe, expect, it, vi } from "vitest"

import type { LoginCheck } from "../src/provider.ts"
import { reporting } from "../src/reports.ts"
import { Allowance } from "../src/reports/allowance.ts"
import { holdCredits, networkRetry, outOfCredit, requeue } from "../src/reports/credits.ts"
import { Room } from "../src/reports/room.ts"
import { signedOut, SignIn } from "../src/reports/sign-in.ts"
import { clock, nextMidnight, nowSeconds } from "../src/reports/time.ts"
import { OUTCOME, type Outcome } from "../src/session/outcome.ts"
import { SESSION } from "./fake-claude.ts"
import { commentsOn, type Given, ready, running } from "./run-support.ts"
import { machine, reread } from "./support.ts"

const HOUR = 3600
const LOGIN: LoginCheck = { ok: true, said: "", endsAt: 0, answered: true }

const outcome = (given: Partial<Outcome> = {}): Outcome => ({ ...OUTCOME, session: SESSION, ...given })
const spent = (): Outcome => outcome({ exhausted: true, resetsAt: nowSeconds() + HOUR })

function scene(given: Given = {}, values: Partial<TicketRecord> = {}) {
  const desk = running(machine(), given)
  const ticket = ready(desk, "The header", "Change it.", values)
  const signIn = new SignIn(desk)
  return { desk, ticket, signIn, allowance: new Allowance(desk, signIn), now: () => reread(desk.board, ticket) }
}

/** The same run, with other settings of the runner than its file's. */
function set(desk: ReturnType<typeof running>, values: Partial<typeof desk.config.runner>): void {
  desk.config = { ...desk.config, runner: { ...desk.config.runner, ...values } }
}

describe("a ticket out of credit", () => {
  it("waits on the subscription alone, and only when told to", () => {
    const { desk } = scene()
    expect(outOfCredit(desk, spent())).toBe(true)
    expect(outOfCredit(desk, outcome())).toBe(false)
    const billed = { ...desk.config, claude: { ...desk.config.claude, provider: "anthropic" as const } }
    expect(outOfCredit({ config: billed }, spent())).toBe(false)
    set(desk, { wait_for_credits: false })
    expect(outOfCredit(desk, spent())).toBe(false)
    holdCredits(desk, spent())
    expect([desk.waits.held("spent"), desk.shown]).toEqual([0, []])
  })

  it("holds the runner until the hour the credits name, and says when they are back", async () => {
    const { desk, allowance } = scene()
    const ended = spent()
    holdCredits(desk, ended)
    expect(await allowance.underReserve()).toBe(ended.resetsAt)
    expect(desk.shown).toMatchObject([{ text: expect.stringContaining(clock(ended.resetsAt)) }])
    desk.waits.hold("spent", nowSeconds() - 1)
    expect(await allowance.waitingForCredits()).toBe(0)
    expect(desk.said.at(-1)).toContain("the credits are back")
  })

  it("goes back ticked, with its session", () => {
    const { desk, ticket, now } = scene({}, { status: "progress" })
    const ended = spent()
    const result = requeue(desk, ticket, "ready", ended, { note: "Kept." })
    expect(result).toMatchObject({ status: "waiting", reason: `out of credit until ${clock(ended.resetsAt)}` })
    expect(now()).toMatchObject({ status: "ready", waiting: true, session: expect.stringContaining(SESSION) })
    expect(commentsOn(desk, ticket)[0]).toContain("Kept.")
    expect([desk.shown, desk.rung]).toEqual([[], []])
  })

  it("is parked once, and its session emptied", async () => {
    const { desk, ticket, allowance, now } = scene({}, { session: SESSION })
    const ticked = ready(desk, "Another", "x", { waiting: true, session: SESSION })
    const until = nowSeconds() + HOUR
    expect(await allowance.park([ticket, ticked], until)).toEqual([
      { ticket: "The header", id: ticket.id, status: "waiting", reason: `out of credit until ${clock(until)}` },
    ])
    expect(now()).toMatchObject({ status: "ready", waiting: true, session: "" })
    expect(reread(desk.board, ticked).session).toBe(SESSION)
    expect(await allowance.park([now()], until)).toEqual([])
    expect([commentsOn(desk, ticket).length, commentsOn(desk, ticked).length]).toEqual([1, 0])
  })

  it("is parked under the day's limit by that name, rather than blaming the credit", async () => {
    const { desk, ticket, allowance } = scene({ text: "[budget]\ndaily_usd = 10.0\n", spentToday: () => 12.5 })
    expect(await allowance.underReserve()).toBe(nextMidnight())
    await allowance.park([ticket])
    expect(commentsOn(desk, ticket)[0]).toContain(desk.voice.say("budget-parked", { when: "00:00" }))
    expect(desk.waits.held("budget")).toBeGreaterThan(nowSeconds())
    expect(desk.shown).toHaveLength(1)
  })
})

describe("what stops a pass from starting anything", () => {
  it("warns once as the day's limit comes near", () => {
    const { desk, allowance } = scene({ text: "[budget]\ndaily_usd = 10.0\n", spentToday: () => 8.5 })
    expect([allowance.budgetReached(), allowance.budgetReached()]).toEqual([0, 0])
    expect(desk.shown).toMatchObject([{ text: expect.stringContaining("85") }])
  })

  it("keeps the reserve, and says when it lifts", async () => {
    let percent = 96
    const resetsAt = nowSeconds() + HOUR
    const { desk, allowance } = scene({
      usage: { used: () => Promise.resolve({ percent, resetsAt }), read: () => Promise.resolve(null), lastRead: () => 0, tokenExpired: () => false },
    })
    set(desk, { credit_reserve_percent: 5 })
    expect([await allowance.underReserve(), await allowance.underReserve()]).toEqual([resetsAt, resetsAt])
    expect(desk.shown).toHaveLength(1)
    percent = 12
    expect(await allowance.underReserve()).toBe(0)
    expect(desk.shown).toHaveLength(2)
  })

  it("says once that nobody could read the usage, and stops nothing", async () => {
    const usage = { used: () => Promise.resolve(null), read: () => Promise.resolve(null), lastRead: () => 0, tokenExpired: () => false }
    const { desk, allowance } = scene({ usage })
    expect([await allowance.reserve(), await allowance.reserve()]).toEqual([0, 0])
    expect(desk.said.filter((line) => line.includes("usage unknown"))).toHaveLength(1)
    expect(desk.said.join()).toContain("never read")
    expect(desk.shown).toHaveLength(1)
  })

  it("blames the sign-in when the usage went unread because it is gone", async () => {
    const usage = { used: () => Promise.resolve(null), read: () => Promise.resolve(null), lastRead: () => 0, tokenExpired: () => true }
    const { desk, allowance } = scene({ usage, login: () => Promise.resolve({ ...LOGIN, ok: false }) })
    expect(await allowance.reserve()).toBe(desk.waits.held("login"))
    expect(desk.said.join()).not.toContain("usage unknown")
  })
})

describe("the sign-in", () => {
  it("is said gone once, reminded an hour in, and said back", async () => {
    let ok = false
    const { desk, signIn, allowance } = scene({ login: () => Promise.resolve({ ...LOGIN, ok }) })
    await signIn.check()
    signedOut(desk)
    expect(desk.shown).toMatchObject([{ text: expect.stringContaining("1 ticket") }])
    const kept = desk.waits.kept.get("login")
    if (kept) kept.since -= 2 * HOUR
    signedOut(desk)
    signedOut(desk)
    expect(desk.shown).toHaveLength(2)
    expect(await allowance.underReserve()).toBeGreaterThan(nowSeconds())
    ok = true
    expect(await allowance.underReserve()).toBe(0)
    expect(desk.shown).toHaveLength(3)
    expect(desk.waits.held("login")).toBe(0)
  })

  it("names the key that can answer meanwhile, without choosing it", async () => {
    const { desk, signIn } = scene({ login: () => Promise.resolve({ ...LOGIN, ok: false }) })
    desk.config = { ...desk.config, openrouter: { ...desk.config.openrouter, key: "sk-or-1234567890" } }
    await signIn.check()
    expect(desk.shown).toMatchObject([{ text: expect.stringContaining("OpenRouter") }])
    expect(desk.config.claude.provider).not.toBe("openrouter")
  })

  it("is asked for at most every five minutes, and a silent CLI changes nothing", async () => {
    const login = vi.fn(() => Promise.resolve({ ...LOGIN, ok: false, answered: false }))
    const { desk, signIn } = scene({ login })
    await signIn.check()
    await signIn.check()
    expect(login).toHaveBeenCalledTimes(1)
    await signIn.check({ force: true })
    expect(login).toHaveBeenCalledTimes(2)
    expect([desk.waits.held("login"), desk.shown]).toEqual([0, []])
  })

  it("warns once a day in its last three", async () => {
    const endsAt = nowSeconds() + 48 * HOUR
    const { desk, signIn } = scene({ login: () => Promise.resolve({ ...LOGIN, endsAt }) })
    await signIn.check()
    await signIn.check({ force: true })
    expect(desk.shown).toMatchObject([{ text: expect.stringContaining(clock(endsAt)) }])
  })
})

describe("a cut of the network", () => {
  it("puts the ticket back a little later, until it has been tried enough", () => {
    const { desk, ticket, now } = scene({}, { status: "progress" })
    set(desk, { network_retries: 2 })
    const cut = outcome({ network: true, seconds: 12.34, cost: 0.5 })
    expect(networkRetry(desk, ticket, "ready", outcome())).toBeNull()
    const first = networkRetry(desk, ticket, "ready", cut)
    expect(first).toMatchObject({ status: "network-retry", session: SESSION, seconds: 12.3, cost_usd: 0.5 })
    expect(Math.abs(Date.parse(now().scheduled) / 1000 - nowSeconds() - 5 * 60)).toBeLessThan(61)
    expect(now()).toMatchObject({ waiting: true, status: expect.stringMatching(/ready|waiting/) })
    expect(networkRetry(desk, ticket, "ready", cut)).not.toBeNull()
    expect(networkRetry(desk, ticket, "ready", cut)).toBeNull()
    expect(networkAttempts(desk.board, ticket.id)).toBe(2)
    expect(commentsOn(desk, ticket)).toHaveLength(2)
  })
})

describe("the room on this machine", () => {
  it("starts nothing on overloaded cores, and says so once while it lasts", async () => {
    let load: { load: number; cores: number } | null = { load: 40, cores: 8 }
    const { desk } = scene({ resources: { overloaded: () => load } })
    const room = new Room(desk)
    expect([await room.forASession(), await room.forASession()]).toEqual([false, false])
    expect(desk.said).toHaveLength(1)
    expect(desk.said[0]).toContain("40.0")
    load = null
    expect(await room.forASession()).toBe(true)
    load = { load: 41, cores: 8 }
    await room.forASession()
    expect(desk.said).toHaveLength(2)
  })

  it("is not stopped by a tidy that throws, and tidies once", async () => {
    const tidy = vi.fn(() => Promise.reject(new StoreError("the board is locked")))
    const { desk } = scene({ tidy, resources: { shortOfDisk: () => 1000 } })
    const room = new Room(desk)
    expect([await room.onDisk(), await room.onDisk()]).toEqual([false, false])
    expect(tidy).toHaveBeenCalledTimes(1)
    expect(desk.said.join()).toContain("tidy failed: the board is locked")
    expect(desk.shown).toMatchObject([{ title: "Ponos — disk full", urgent: true }])
  })

  it("carries on when the tidy made some", async () => {
    let free: number | null = 1000
    const tidy = () => Promise.resolve(void (free = null))
    const { desk } = scene({ tidy, resources: { shortOfDisk: () => free } })
    expect(await new Room(desk).forASession()).toBe(true)
    expect(desk.shown).toEqual([])
  })
})

it("hands the other chapters a run's own voice", async () => {
  const { desk, ticket, allowance, now } = scene({}, { status: "progress" })
  const told = reporting(desk, allowance)
  expect(await told.underReserve()).toBe(false)
  told.set(ticket, { status: "review" })
  told.comment(ticket, "Done.")
  expect([now().status, commentsOn(desk, ticket)]).toEqual(["review", ["Done."]])
  holdCredits(desk, spent())
  expect(await told.underReserve()).toBe(true)
})
