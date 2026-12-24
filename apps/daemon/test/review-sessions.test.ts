import { join } from "node:path"

import { followedSessions } from "@ponos/db"
import { describe, expect, it } from "vitest"

import { prepare } from "../src/preparation.ts"
import type { PreparedJob } from "../src/preparation/desk.ts"
import type { Reading } from "../src/review.ts"
import { reviewSessions } from "../src/review-sessions.ts"
import { NotStarted } from "../src/session/outcome.ts"
import { paid } from "../src/session/paid.ts"
import { steer } from "../src/steering.ts"
import { requestStop } from "../src/stopping.ts"
import { fakeClaude, isThere, type Play, SESSION, until } from "./fake-claude.ts"
import { commentsOn, type Given, open, ready, running } from "./run-support.ts"
import { machine, sh, write } from "./support.ts"

function scene(play: Play = {}, given: Given = {}) {
  const on = machine()
  const claude = fakeClaude(on, { answer: "REVIEW: ok", ...play })
  const desk = running(on, given)
  const ticket = ready(desk, "The header", "Change it.", { kind: "writing", model: "opus" })
  const launch = { prompt: "work", cwd: on.root, log: join(on.root, "run.jsonl"), session: SESSION }
  return { on, claude, desk, ticket, launch }
}

/** What follows that option on a command line. */
const after = (args: readonly string[], name: string): string => (args.includes(name) ? (args[args.indexOf(name) + 1] ?? "") : "")

const githubEnvironment = (owner: string) => Promise.resolve({ GH_TOKEN: `token of ${owner}` })

describe("a session of a run", () => {
  it("is paid for by the ticket, held to its share of the cores, and followed no more once over", async () => {
    const { claude, desk, ticket, launch } = scene({}, { workers: () => 3 })
    const outcome = await paid(desk, ticket.id, { ...launch, environment: { MINE: "yes" } })
    expect([outcome.cost, desk.spending.today()]).toEqual([0.25, 0.25])
    const [seen] = claude.seen()
    expect(seen?.environment).toMatchObject({ MINE: "yes" })
    expect(Object.values(seen?.environment ?? {})).toContain("3")
    expect(followedSessions(desk.board)).toEqual([])
  })

  it("is on disk while it goes, with the ticket's job, and ends when the console asks", async () => {
    const { on, desk, ticket, launch } = scene({ waits: "signal" })
    const going = paid(desk, ticket.id, { ...launch, record: "the job" })
    await until(() => isThere(on, "ready"))
    expect(followedSessions(desk.board)).toMatchObject([{ session: SESSION, ticket: ticket.id, job: "the job" }])
    requestStop(ticket.id, "pause")
    expect((await going).stopped).toBe(true)
    expect(followedSessions(desk.board)).toEqual([])
  })

  it("leaves under the ticket a message it ended without reading", async () => {
    const { on, desk, ticket, launch } = scene({ waits: "go" })
    const going = paid(desk, ticket.id, { ...launch, record: "the job" })
    await until(() => isThere(on, "ready"))
    expect(steer(SESSION, "In blue.", { comment: "While it ran: in blue." })).toBe(true)
    write(on.root, { go: "" })
    await going
    expect(commentsOn(desk, ticket)).toEqual(["While it ran: in blue."])
  })

  it("costs nothing when there is nothing to start", async () => {
    const desk = running(machine())
    const ticket = ready(desk, "The header", "x")
    await expect(paid(desk, ticket.id, { prompt: "x", cwd: "/", log: join(desk.config.path, "..", "x.jsonl") })).rejects.toThrow(NotStarted)
    expect(desk.spending.today()).toBe(0)
  })
})

const reading = (log: string, given: Partial<Reading> = {}): Reading => ({
  base: "main",
  diff: "+ a line",
  cut: false,
  most: 10,
  instructions: "",
  ci: { ran: false, why: "no local CI" },
  captures: [],
  model: "sonnet",
  effort: "",
  log,
  ...given,
})

async function taken(play: Play = {}, given: Given = {}) {
  const one = scene(play, given)
  const job = await prepare(one.desk, one.ticket)
  if (!job) throw new Error("the ticket was not prepared")
  write(job.workdir, { "a.txt": "x" })
  return { ...one, job, sessions: reviewSessions(one.desk) }
}

describe("the two sessions of a self-review", () => {
  it("reads the branch without being able to write, and shows no key of the vault", async () => {
    const { on, claude, desk, job, sessions } = await taken()
    desk.masking.remember("a-key-of-the-vault")
    const said = { command: "make test", code: 1, seconds: 3, timedOut: false, tail: "failed with a-key-of-the-vault" }
    const ci = { ran: true as const, ok: false, ...said }
    const outcome = await sessions.readBranch(job, reading(join(on.root, "review.jsonl"), { ci }))
    expect(outcome.answer).toBe("REVIEW: ok")
    const [seen] = claude.seen()
    expect(after(seen?.args ?? [], "--permission-mode")).toBe("plan")
    expect(after(seen?.args ?? [], "--model")).toBe("sonnet")
    expect(seen?.args).not.toContain("--effort")
    expect(seen?.prompt).toContain("+ a line")
    expect(seen?.prompt).toContain("failed with")
    expect(seen?.prompt).not.toContain("a-key-of-the-vault")
    expect(desk.spending.today()).toBe(0.25)
  })

  it("carries the ticket's own session on, with all it was started with", async () => {
    const { on, claude, desk, job, sessions } = await taken({}, { githubEnvironment })
    sh(job.workdir, "init", "-q")
    sh(job.workdir, "remote", "add", "origin", "git@github.com:acme/site.git")
    const mine: PreparedJob = { ...job, project: { ...job.project, path: job.workdir }, secrets: { KEY: "value" }, workers: 5 }
    // The conversation it carries on, where the CLI filed it.
    await paid(desk, job.ticket.id, { prompt: "work", cwd: job.workdir, log: job.log, session: job.session })
    const run = open(desk, job.ticket)
    const events: unknown[] = []
    run.run = { end: () => undefined, event: (event) => void events.push(event) } as typeof run.run
    const handed = { session: job.session, points: ["`a.py`: no test"], model: "opus", effort: "xhigh" as const, log: join(on.root, "fix.jsonl") }
    expect((await sessions.pickUp(mine, handed)).ok).toBe(true)
    const seen = claude.seen().at(-1)
    expect(after(seen?.args ?? [], "--resume")).toBe(job.session)
    expect(after(seen?.args ?? [], "--effort")).toBe("xhigh")
    expect(after(seen?.args ?? [], "--permission-mode")).toBe(desk.config.runner.permission_mode)
    expect(seen?.prompt).toContain("`a.py`: no test")
    expect(seen?.environment).toMatchObject({ KEY: "value", GH_TOKEN: "token of acme" })
    expect(Object.values(seen?.environment ?? {})).toContain("5")
    expect(events.length).toBeGreaterThan(0)
  })
})
