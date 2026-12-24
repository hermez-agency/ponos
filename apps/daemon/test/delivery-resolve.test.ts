import { existsSync } from "node:fs"
import { join } from "node:path"

import { claimed } from "@ponos/db"
import { describe, expect, test } from "vitest"

import { deliver } from "../src/delivery/validated.ts"
import { NotStarted, OUTCOME } from "../src/session/outcome.ts"
import { BRANCH, PULL, scene, type Scene, type Work } from "./delivery-support.ts"
import { land, reread, sh, write } from "./support.ts"

const conflicting = (options: Scene = {}) => {
  const made = scene({ change: { "app.txt": "ours\n" }, ...options })
  land(made.on, { "app.txt": "theirs\n" })
  return made
}

/** The conflict settled in the files, and the rebase carried to its end. */
const resolving: Work = ({ workdir }) => {
  write(workdir, { "app.txt": "theirs and ours\n" })
  sh(workdir, "add", "-A")
  sh(workdir, "-c", "core.editor=true", "rebase", "--continue")
  return { cost: 0.5, seconds: 60, summary: "both kept", answer: "Kept both.\n\nRESULT: ok — done" }
}

/** What a session that stopped short left, on GitHub and on the ticket. */
async function shortOf(work: Work) {
  const made = conflicting({ run: { work } })
  const was = sh(made.remote, "rev-parse", BRANCH)
  await deliver(made.desk)
  expect(sh(made.remote, "rev-parse", BRANCH)).toBe(was)
  expect(made.landed("app.txt")).toBe("theirs")
  return made
}

describe("a conflict", () => {
  test("is resolved by a session, pushed and merged", async () => {
    const { on, desk, ticket, github, landed } = conflicting({ run: { work: resolving }, values: { cost: 1 } })
    expect(await deliver(desk)).toMatchObject([{ status: "done", cost_usd: 0.5, seconds: 60 }])
    expect(landed("app.txt")).toBe("theirs and ours")
    expect(desk.sent).toMatchObject([{ errand: "resolve", detail: "main" }])
    for (const said of ["Change it.", "`app.txt`", "landed", "+ours"]) expect(desk.sent[0]?.body).toContain(said)
    expect(github.read().pulls[PULL]?.comments[0]).toContain("Kept both.")
    expect(reread(desk.board, ticket)).toMatchObject({ status: "done", cost: 1.5 })
    expect(claimed(desk.board).size).toBe(0)
    expect(existsSync(join(on.state, "scratch", `resolve-${ticket.id.slice(-8)}`))).toBe(false)
  })

  test("is left to you where the configuration says so", async () => {
    for (const runner of [{ resolve_conflicts: false }, { resolve_conflicts_except: "Autre, site " }]) {
      const { desk, remote } = conflicting({ run: { runner } })
      const was = sh(remote, "rev-parse", BRANCH)
      await deliver(desk)
      expect(desk.stops).toMatchObject([{ code: "merge.refused", blocked: true }])
      expect(desk.stops[0]?.detail).toContain("app.txt")
      expect(desk.sent).toEqual([])
      expect(sh(remote, "rev-parse", BRANCH)).toBe(was)
    }
  })

  test("waits in validated under the credit reserve", async () => {
    const { desk, ticket } = conflicting({ run: { underReserve: () => Promise.resolve(true) } })
    expect(await deliver(desk)).toEqual([])
    expect(reread(desk.board, ticket).status).toBe("validated")
    expect(desk.claimed.has(ticket.id)).toBe(true)
  })

  test("that is a decision is asked about, and nothing is pushed on the branch", async () => {
    const { desk } = await shortOf(() => ({ ok: false, blocked: true, summary: "Which one?" }))
    expect(desk.stops).toMatchObject([{ code: "merge.conflict-decision", question: "Which one?", blocked: true }])
  })

  test("left in the middle of its rebase is not believed", async () => {
    const { desk } = await shortOf(() => ({}))
    expect(desk.stops).toMatchObject([{ code: "merge.conflict-unfinished", detail: desk.voice.say("unfinished-rebase") }])
  })

  test("committed with its markers is not believed, and is set aside to be read", async () => {
    const { desk, remote } = await shortOf(({ workdir }) => {
      sh(workdir, "add", "-A")
      sh(workdir, "-c", "core.editor=true", "rebase", "--continue")
      return {}
    })
    expect(desk.stops[0]?.detail).toBe(desk.voice.say("unfinished-markers", { files: "`app.txt`" }))
    expect(sh(remote, "branch", "--list", `${BRANCH}-rebased-*`)).not.toBe("")
  })

  test("given up on its old base is not believed", async () => {
    const { desk } = await shortOf(({ workdir }) => {
      sh(workdir, "rebase", "--abort")
      return {}
    })
    expect(desk.stops[0]?.detail).toBe(desk.voice.say("unfinished-base", { base: "main" }))
  })

  test("resolved with work left uncommitted is not believed", async () => {
    const { desk } = await shortOf((job, errand) => {
      resolving(job, errand)
      write(job.workdir, { "app.txt": "one more thing\n" })
      return {}
    })
    expect(desk.stops[0]?.detail).toBe(desk.voice.say("unfinished-dirty"))
  })

  test("never overwrites what somebody pushed meanwhile", async () => {
    const theirs = { commit: "" }
    const { on, desk, remote } = conflicting()
    desk.runSession = (job) => {
      resolving(job, "resolve")
      theirs.commit = land(on, { "mine.txt": "by hand\n" }, BRANCH)
      return Promise.resolve({ ...OUTCOME, ok: true })
    }
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "merge.pushed-over", blocked: true }])
    expect(sh(remote, "rev-parse", BRANCH)).toBe(theirs.commit)
  })

  test("cut for want of credit goes back to validated", async () => {
    const { desk } = await shortOf(() => ({ ok: false, exhausted: true }))
    expect([desk.requeued, desk.stops]).toEqual([["validated"], []])
  })

  test("whose session does not start fails, its claim let go", async () => {
    const { desk } = conflicting()
    desk.runSession = () => Promise.reject(new NotStarted("no claude"))
    await deliver(desk)
    expect(desk.stops).toMatchObject([{ code: "session.not-started", detail: "no claude" }])
    expect(claimed(desk.board).size).toBe(0)
  })
})
