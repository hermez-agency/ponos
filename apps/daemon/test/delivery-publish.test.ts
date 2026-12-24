import { existsSync } from "node:fs"

import { claimed } from "@ponos/db"
import { describe, expect, test } from "vitest"

import { publish } from "../src/delivery/publish.ts"
import { carryOut, deliver } from "../src/delivery/validated.ts"
import { NotStarted, OUTCOME } from "../src/session/outcome.ts"
import { deliveryDesk, hub, type Scene } from "./delivery-support.ts"
import { machine, newTicket, reread } from "./support.ts"

function publishing(run: Scene["run"] = {}) {
  const on = machine()
  hub(on)
  const desk = deliveryDesk(on, run)
  const ticket = newTicket(desk.board, "A post", { status: "validated", kind: "publication", mission: "The post." })
  return { desk, ticket, status: () => reread(desk.board, ticket).status }
}

describe("a publication", () => {
  test("claims its ticket, hands the page as it stands to a session, and closes it", async () => {
    const seen: string[] = []
    const { desk, ticket, status } = publishing()
    desk.runSession = (job) => {
      seen.push(status(), claimed(desk.board).get(ticket.id) ?? "", job.body, String(job.delivers))
      return Promise.resolve({ ...OUTCOME, ok: true, summary: "posted on Instagram", seconds: 90 })
    }
    expect(await deliver(desk)).toMatchObject([{ status: "done", kind: "delivery" }])
    expect(seen).toEqual(["progress", "validated", "The post.", "false"])
    expect([status(), claimed(desk.board).size]).toEqual(["done", 0])
    expect(desk.comments[0]).toContain("posted on Instagram")
    expect(desk.told[0]).toMatch(/^published:/)
  })

  test("whose session does not start fails, and lets its claim go", async () => {
    const { desk } = publishing()
    desk.runSession = () => Promise.reject(new NotStarted("no claude"))
    expect(await deliver(desk)).toMatchObject([{ code: "session.not-started" }])
    expect(claimed(desk.board).size).toBe(0)
  })

  test("that went out but could not be written keeps its claim, so that it is never posted twice", async () => {
    const { desk, ticket } = publishing()
    const { set } = desk
    desk.set = (one, values) => {
      if (values.status === "done") throw new Error("the board did not answer")
      set(one, values)
    }
    await expect(publish(desk, ticket, await desk.projectOf(ticket))).rejects.toThrow("did not answer")
    expect(claimed(desk.board).get(ticket.id)).toBe("validated")
  })

  test("that failed keeps its folder, and says where", async () => {
    const { desk } = publishing({ work: () => ({ ok: false, summary: "signed out" }) })
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "publish.failed", detail: "signed out" }])
    const kept = /\/\S*deliver-\w+/.exec(desk.stops[0]?.note ?? "")?.[0] ?? ""
    expect(existsSync(kept)).toBe(true)
  })

  test("out of credit, or cut by the network, goes back to validated", async () => {
    for (const cut of [{ exhausted: true }, { network: true }]) {
      const { desk } = publishing({ work: () => ({ ok: false, ...cut }) })
      await deliver(desk)
      expect([desk.requeued, desk.stops, claimed(desk.board).size]).toEqual([["validated"], [], 0])
    }
  })

  test("forced says so, and carries what preparing it cost", async () => {
    const { desk, ticket } = publishing({ work: () => ({ cost: 1, seconds: 60 }) })
    const prepared = { forced: "Forced.", outcome: { ...OUTCOME, cost: 2, seconds: 30 } }
    const done = await publish(desk, ticket, await desk.projectOf(ticket), prepared)
    expect(done).toMatchObject({ cost_usd: 3, seconds: 90 })
    expect(desk.comments[0]).toContain("Forced.")
  })

  test("waits for its browser profile, and gives it back once out", async () => {
    const { desk, ticket } = publishing()
    const errand = { ticket, project: await desk.projectOf(ticket) }
    desk.profiles.set("default", "another")
    expect(await carryOut(desk, errand)).toBeNull()
    expect(desk.sent).toEqual([])
    expect(desk.profiles.get("default")).toBe("another")
    desk.profiles.clear()
    expect(await carryOut(desk, errand)).toMatchObject({ status: "done" })
    expect(desk.profiles.size).toBe(0)
  })

  test("several run side by side, never more than the places there are", async () => {
    const { desk } = publishing({ runner: { max_concurrent: 2 }, takeProfiles: () => [] })
    for (const title of ["b", "c", "d"]) newTicket(desk.board, title, { status: "validated", kind: "publication" })
    let [now, most] = [0, 0]
    desk.runSession = async () => {
      now += 1
      most = Math.max(most, now)
      await new Promise((done) => setTimeout(done, 5))
      now -= 1
      return { ...OUTCOME, ok: true }
    }
    expect(await deliver(desk)).toHaveLength(4)
    expect(most).toBe(2)
  })
})
