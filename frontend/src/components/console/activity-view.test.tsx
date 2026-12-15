import { beforeEach, describe, expect, test, vi } from "vitest"

import { api } from "@/lib/api"
import type { ActivityEvent } from "@/lib/types"
import { activity } from "@/resources/activity"
import { readActivity, sentence, typesOf, whoIs } from "./activity-view"

/* The journal's rows: what the server says of an event, said in a sentence, and
 * the filters the page carries turned into the request — a family into its kinds,
 * a period into a moment. */

const event = (more: Partial<ActivityEvent>): ActivityEvent => ({
  id: "run:1:end",
  at: "2026-12-14T10:00:00+00:00",
  type: "session.done",
  ticket: "a".repeat(32),
  public_id: "PON-12",
  title: "Fix the footer",
  project: "p1",
  actor: "runner",
  detail: {},
  ...more,
})

beforeEach(() => vi.restoreAllMocks())

describe("an event, in a sentence", () => {
  test("a session says how long it took and what it cost, a blocked one why", () => {
    expect(sentence(event({ detail: { seconds: 720, cost: 0.42 } }))).toBe("Session finished · 12 min · $0.42")
    expect(sentence(event({ type: "session.blocked", detail: { seconds: 60, reason: "needs a token" } }))).toBe(
      "Session blocked — needs a token · 1 min"
    )
  })

  test("a ticket says where it came from, a vault entry its name and nothing else", () => {
    expect(sentence(event({ type: "ticket.created", detail: { origin: "schedule" } }))).toBe("Ticket created by a schedule")
    expect(sentence(event({ type: "vault.revoked", ticket: "", detail: { name: "MA_CLE" } }))).toBe(
      "Vault entry revoked: MA_CLE"
    )
  })

  test("Ponos itself is not a person's name", () => {
    expect(whoIs(event({ actor: "runner" }))).toBe("Ponos")
    expect(whoIs(event({ actor: "Salva" }))).toBe("Salva")
  })
})

describe("the filters of the page", () => {
  test("a family is every kind it holds, one kind is itself, nothing is nothing", () => {
    expect(typesOf("session.*")).toEqual(["session.started", "session.done", "session.blocked", "session.failed"])
    expect(typesOf("pr.merged")).toEqual(["pr.merged"])
    expect(typesOf("")).toEqual([])
  })

  test("the page asks the server for what the filters say, and reads the rows it gets back", async () => {
    const asked = vi.spyOn(api, "activity").mockResolvedValue({
      events: [event({ id: "a" }), event({ id: "b", type: "ticket.status", detail: { from: "ready", to: "review" } })],
      total: 41,
      page: 2,
      per_page: 30,
    })
    const read = await readActivity({ project: "p1", type: "session.*", page: 2 })
    expect(asked).toHaveBeenCalledWith(
      expect.objectContaining({
        project: "p1",
        type: "session.started,session.done,session.blocked,session.failed",
        page: 2,
        per_page: 30,
      })
    )
    expect(read.total).toBe(41)
    expect(read.items.map((row) => row.id)).toEqual(["a", "b"])
    expect(read.items[0]?.summary).toContain("PON-12 · Fix the footer")
    // Not asked for what the filters leave unsaid.
    const none = vi.spyOn(api, "activity").mockResolvedValue({ events: [], total: 0, page: 1, per_page: 30 })
    await readActivity({})
    expect(none.mock.calls.at(-1)?.[0]).toMatchObject({ project: undefined, type: undefined, since: undefined })
  })

  test("a row opens through the record's read view", async () => {
    vi.spyOn(api, "activity").mockResolvedValue({ events: [event({ id: "x" })], total: 1, page: 1, per_page: 30 })
    await readActivity({})
    const one = (await activity.getItem({ id: "x" })) as unknown as { data: { id: string } }
    expect(one.data.id).toBe("x")
  })
})
