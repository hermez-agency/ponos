import { billingProbed, getTicket, heldAccounts, listTickets, repairing, type TicketRecord, waitingForBase } from "@ponos/db"
import { describe, expect, test } from "vitest"

import { forced, forceMerge } from "../src/delivery/forced.ts"
import { deliver } from "../src/delivery/validated.ts"
import { BRANCH, branchOf, pull, PULL, scene, type Scene } from "./delivery-support.ts"
import { land, newTicket, reread } from "./support.ts"

const NOT_STARTED =
  "The job was not started because recent account payments have failed or your spending limit needs to be increased."
const WORKFLOW = { "app.txt": "one\n", ".github/workflows/ci.yml": "on: push\n" }

describe("an account GitHub's billing holds", () => {
  test("its merges wait in validated, it is said once, and they go on once paid", async () => {
    const other = "https://github.com/x/y/pull/2"
    const { clone, desk, ticket, github } = scene({
      given: { checks: [{ name: "tests" }], annotation: NOT_STARTED, pulls: { [other]: pull("ticket/other") } },
      run: { runner: { rebase: false } },
    })
    branchOf(clone, "ticket/other", { "second.txt": "two\n" })
    const second = newTicket(desk.board, "Second", { status: "validated", kind: "code", pull_request: other })
    const both = () => [ticket, second].map((one) => reread(desk.board, one))
    expect(await deliver(desk)).toEqual([])
    expect(both()).toMatchObject([{ status: "validated", block: "ci.billing" }, { status: "validated", block: "ci.billing" }])
    expect([desk.announced.length, desk.stops, desk.sent]).toEqual([1, [], []])

    github.change((now) => (now.calls = []))
    expect(await deliver(desk)).toEqual([])
    expect([github.asked("api"), github.asked("run rerun")]).toEqual([0, 0])

    billingProbed(desk.board, "x", 0)
    expect(await deliver(desk)).toEqual([])
    expect([github.asked("run rerun"), desk.announced.length]).toEqual([1, 1])

    github.change((now) => (now.starts = true))
    billingProbed(desk.board, "x", 0)
    expect(await deliver(desk)).toMatchObject([{ status: "done" }, { status: "done" }])
    expect(both()).toMatchObject([{ block: "" }, { block: "" }])
    expect([heldAccounts(desk.board), desk.announced.length]).toEqual([[], 1])
  })
})

const onRedBase = (options: Scene = {}) => {
  const made = scene({ files: WORKFLOW, ...options, given: { checks: [{ name: "tests", onBase: true }] } })
  const { clone, desk } = made
  const force = async (ticket: TicketRecord) =>
    forceMerge(desk, { ticket, project: await desk.projectOf(ticket), workdir: clone, base: "main" }, PULL)
  const repairs = () => listTickets(desk.board).filter((one) => one.title.startsWith("Repair"))
  return { ...made, force, repairs }
}

describe("a base that is red", () => {
  test("sets every pull request aside, and one repair is opened for all of them", async () => {
    const { desk, ticket, github, force, repairs } = onRedBase()
    const second = newTicket(desk.board, "Second", { status: "progress" })
    expect(await force(ticket)).toMatchObject({ later: true })
    expect(await force(second)).toMatchObject({ later: true })
    expect(waitingForBase(desk.board, second.id)).toMatchObject({ base: "main", names: ["tests"] })
    expect(repairs()).toMatchObject([{ title: "Repair main of Site", status: "ready", priority: 75, kind: "code", subtype: "Bug" }])
    expect(getTicket(desk.board, repairs()[0]?.id ?? "")?.mission).toContain("`tests` — https://github.com/x/y/actions/runs/7")
    expect(github.asked("pr merge")).toBe(0)
  })

  test("still red once its repair is done, gets a new one", async () => {
    const { desk, ticket, force, repairs } = onRedBase()
    await force(ticket)
    for (const one of repairs()) desk.set(one, { status: "done" })
    await force(ticket)
    expect(repairs()).toHaveLength(2)
  })

  test("the pull request of its repair is validated without a review, and no other", () => {
    const { desk, ticket } = onRedBase()
    const project = { name: "Site", path: "/x", page_id: "", github: "", brief: "", note: "", cloned: "" }
    expect(forced(desk, "code", project, ticket)).toBe("")
    repairing(desk.board, "https://github.com/x/y", "main", ticket.id)
    expect(forced(desk, "code", project, ticket)).toContain(desk.voice.say("forced-by-repair"))
    expect(forced(desk, "writing", project, ticket)).toBe("")
  })

  test("a ticket waits for it without a word, and merges by itself once it is green", async () => {
    const { desk, ticket, github, force } = onRedBase()
    await force(ticket)
    expect(await deliver(desk)).toEqual([])
    expect(desk.comments).toEqual([])
    github.change((now) => (now.checks = [{ name: "tests" }]))
    expect(await deliver(desk)).toMatchObject([{ status: "done" }])
    expect(desk.comments[0]).toContain("green again")
    expect(waitingForBase(desk.board, ticket.id)).toBeNull()
  })

  test("a pull request handed to a session for it goes back to validated without a question", async () => {
    const { desk, ticket } = onRedBase()
    expect(await deliver(desk)).toMatchObject([{ status: "waiting", reason: "merge.base-red" }])
    expect(reread(desk.board, ticket).status).toBe("validated")
    expect(desk.comments.at(-1)).toContain("Repair main of Site")
    expect([desk.stops, desk.sent]).toEqual([[], []])
  })
})

const forcing = async (options: Scene) => {
  const made = scene({ files: WORKFLOW, ...options })
  if (options.change) land(made.on, { "app.txt": "theirs\n" })
  const { desk, ticket, clone } = made
  const job = { ticket, project: await desk.projectOf(ticket), workdir: clone, base: "main" }
  return { ...(await forceMerge(desk, job, PULL)), asked: made.github.asked("pr merge") }
}

const refusing = (...refuses: string[]) => ({ pulls: { [PULL]: pull(BRANCH, { refuses }) } })

describe("a merge forced", () => {
  test("goes through on a green CI", async () => {
    expect(await forcing({ given: { checks: [{ name: "tests" }] } })).toEqual({ refusal: "", later: false, asked: 1 })
  })

  test("only not yet is left to the validated column", async () => {
    expect(await forcing({ given: refusing("Head branch is out of date") })).toMatchObject({ later: true, asked: 1 })
    const conflicting = await forcing({ change: { "app.txt": "ours\n" } })
    expect(conflicting).toMatchObject({ later: true, asked: 0 })
    expect(conflicting.refusal).toContain("conflicts with its base")
    const running = await forcing({ given: { checks: [{ name: "image", pending: true }] } })
    expect(running).toMatchObject({ later: true, asked: 0 })
    expect(running.refusal).toContain("still running")
  })

  test("that is a question waits in review, and says why", async () => {
    const red = await forcing({ given: { checks: [{ name: "tests", red: "always" }] } })
    expect(red).toMatchObject({ later: false, asked: 0 })
    expect(red.refusal).toContain("`tests`")
    const policy = await forcing({ given: refusing("the base branch policy prohibits the merge") })
    expect(policy).toMatchObject({ later: false, asked: 1 })
    expect(policy.refusal).toContain("policy")
  })

  test("held by the account's billing waits in validated", async () => {
    const held = await forcing({ given: { checks: [{ name: "tests" }], annotation: NOT_STARTED } })
    expect(held).toMatchObject({ later: true, asked: 0 })
  })
})
