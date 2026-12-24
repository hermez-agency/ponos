import { chmodSync, mkdirSync, statSync } from "node:fs"
import { join } from "node:path"

import { Voice } from "@ponos/core"
import { describe, expect, it } from "vitest"

import {
  captures,
  capturesDir,
  closeCaptures,
  DIFF_LIMIT,
  fixes,
  isReviewed,
  MOST_CAPTURES,
  MOST_POINTS,
  openCaptures,
  type PickUp,
  pointText,
  type Reading,
  type ReviewDesk,
  section,
  selfReview,
  verdict,
} from "../src/review.ts"
import { type Job, type Outcome, OUTCOME } from "../src/session/outcome.ts"
import { commit, desk, folder, machine, newTicket, repository, sh, write } from "./support.ts"

describe("the verdict", () => {
  it("has no point when it is ok, and is none when nothing is said", () => {
    expect(verdict("All there.\nREVIEW: ok")).toEqual([])
    expect(verdict("**REVIEW: OK**")).toEqual([])
    for (const answer of ["I found nothing.", "REVIEW: blocking", ""]) expect(verdict(answer)).toBeNull()
  })

  it("is read point by point, with the files", () => {
    const points = verdict(
      "I read the diff.\n> REVIEW: blocking\n- `src/ponos/review.py`: the cap is never applied\n" +
        "* tests/test_review.py — no case for the limit\n\n1. the done criterion asks for a guide page\n",
    )
    expect(points).toEqual([
      { file: "src/ponos/review.py", reason: "the cap is never applied" },
      { file: "tests/test_review.py", reason: "no case for the limit" },
      { file: "", reason: "the done criterion asks for a guide page" },
    ])
    expect(points?.map(pointText)[0]).toBe("`src/ponos/review.py`: the cap is never applied")
    expect(points?.map(pointText)[2]).toBe("the done criterion asks for a guide page")
  })

  it("is the last one said, and keeps the first points only", () => {
    expect(verdict("REVIEW: blocking\n- a.py: x\n\nOn second thought:\nREVIEW: ok")).toEqual([])
    const bullets = Array.from({ length: 20 }, (_, n) => `- f${n}.py: reason ${n}`)
    const many = verdict(["REVIEW: blocking", ...bullets].join("\n"))
    expect(many).toHaveLength(MOST_POINTS)
    expect(many?.[0]).toEqual({ file: "f0.py", reason: "reason 0" })
    expect(verdict("REVIEW: blocking\nsrc/a.ts: missing key")).toEqual([{ file: "src/a.ts", reason: "missing key" }])
  })
})

it("reads what the session fixed and left from its lines", () => {
  const said = "Dealt with.\nFIXED: src/a.py — applied\n- **LEFT:** docs/guide.md — out of the ticket\nRESULT: ok — x"
  expect(fixes(said)).toEqual({ fixed: ["src/a.py — applied"], left: ["docs/guide.md — out of the ticket"] })
  expect(fixes("RESULT: ok — done")).toEqual({ fixed: [], left: [] })
})

it("tells the pull request what was raised, fixed and left", () => {
  const points = [
    { file: "a.py", reason: "x" },
    { file: "b.py", reason: "y" },
  ]
  const told = section(new Voice("fr"), { points, fixed: ["a.py — corrigé"], left: ["b.py — non"], finished: true })
  expect(told.startsWith("### Relecture\n")).toBe(true)
  const parts = ["2 points bloquants", "- `a.py`: x", "Corrigés :\n- a.py — corrigé", "Restants :\n- b.py — non"]
  for (const part of parts) expect(told).toContain(part)
  const nothing = { fixed: [], left: [] }
  const untold = section(new Voice("en"), { points, ...nothing, finished: true, summary: "both fixed" })
  expect(untold).toContain("What the session says of it: both fixed")
  const unfinished = section(new Voice("en"), { points: points.slice(1), ...nothing, finished: false, summary: "no" })
  expect(unfinished).toContain("1 blocking point")
  expect(unfinished).toContain("did not finish")
  expect(unfinished).not.toMatch(/Fixed:|: no$/)
})

it("lists the session's screenshots with their date, and nothing else", () => {
  const at = folder()
  expect(captures(join(at, "absent"))).toEqual([])
  write(at, { "mobile/list.PNG": "x", "notes.txt": "no" })
  mkdirSync(join(at, "folder.png"))
  const found = captures(at)
  expect(found).toHaveLength(1)
  expect(found[0]?.startsWith(`${join(at, "mobile", "list.PNG")} (2`)).toBe(true)
  for (let n = 10; n < MOST_CAPTURES + 12; n += 1) write(at, { [`${n}.png`]: "x" })
  expect(captures(at).at(-1)).toBe(`and 3 more in ${at}`)
})

it("keeps the screenshots from the machine's other accounts", () => {
  machine()
  const at = openCaptures("/worktrees/site-1")
  expect(at).toBe(capturesDir("/worktrees/site-1"))
  write(at, { "a.png": "x" })
  chmodSync(join(at, "a.png"), 0o664)
  closeCaptures("/worktrees/site-1")
  expect(statSync(at).mode & 0o077).toBe(0)
  expect(statSync(join(at, "a.png")).mode & 0o077).toBe(0)
})

// -- the pass --------------------------------------------------------------------

function outcome(values: Partial<Outcome> = {}): Outcome {
  return { ...OUTCOME, ok: true, session: "s-ticket", summary: "Done.", ...values }
}
const BLOCKING = "REVIEW: blocking\n- a.py: no test"
const PAGE = "0123456789abcdef0123456789abcdef"

/** A run whose sessions answer `outcomes` in turn, on a branch one line ahead of its base. */
function reviewing(outcomes: Outcome[], { text = "", line = "one more line" }: { text?: string; line?: string } = {}) {
  const on = machine()
  const { clone } = repository(on, { "CLAUDE.md": "One case per module." })
  sh(clone, "checkout", "-q", "-b", "ticket/x")
  if (line) commit(clone, { "a.txt": `${line}\n` })
  const base = desk(on, { text })
  const [read, handed, moved] = [[] as Reading[], [] as PickUp[], [] as string[]]
  const next = () => {
    const answer = outcomes.shift()
    return answer ? Promise.resolve(answer) : Promise.reject(new Error("one session too many"))
  }
  const run: ReviewDesk = {
    ...base,
    ciBeforeReview: () => Promise.resolve({ ran: false, why: "off" }),
    readBranch: (_, reading) => {
      read.push(reading)
      return next()
    },
    pickUp: (_, points) => {
      handed.push(points)
      return next()
    },
    relocate: (session, to) => {
      moved.push(`${session} → ${to}`)
    },
  }
  const job: Job = {
    ticket: newTicket(base.board, "The header"),
    project: { name: "Northwind", path: clone, page_id: PAGE, github: "", brief: "", note: "", cloned: "" },
    branch: "ticket/x",
    base: "main",
    workdir: clone,
    body: "The title.\n\n## Done when\n- a test",
    session: "s-ticket",
    log: join(on.root, "run.jsonl"),
    sessionHome: "/home/of/sessions",
    model: "",
    effort: "",
    agent: { name: "", brief: "", model: "" },
    comments: [],
    notes: [],
    delivers: true,
    secrets: {},
    workers: 1,
    review: "",
  }
  return { on, run, job, read, handed, moved, said: base.said }
}

it("picks the session up once on a blocking review, and never twice", async () => {
  const { on, run, job, read, handed, moved } = reviewing([
    outcome({ session: "s-review", answer: `${BLOCKING}\n- b.py: no doc`, cost: 0.01, seconds: 5 }),
    outcome({ answer: "FIXED: a.py — test added\nLEFT: b.py — no", summary: "x", cost: 0.2, turns: 4, caveats: ["c"] }),
  ])
  const total = await selfReview(run, job, outcome({ cost: 1, turns: 10 }))
  expect(read).toHaveLength(1)
  expect(read[0]).toMatchObject({ model: "sonnet", cut: false, ci: { ran: false, why: "off" } })
  expect(read[0]?.instructions).toBe("One case per module.")
  expect(read[0]?.diff).toContain("+one more line")
  expect(read[0]?.log).toBe(join(on.root, "run-review.jsonl"))
  expect(handed).toEqual([
    expect.objectContaining({
      session: "s-ticket",
      points: ["`a.py`: no test", "`b.py`: no doc"],
      log: join(on.root, "run-review-fix.jsonl"),
    }),
  ])
  expect(moved).toEqual([`s-ticket → ${job.workdir}`, "s-ticket → /home/of/sessions"])
  expect(total).toMatchObject({ turns: 14, seconds: 5, summary: "Done.", caveats: ["c"] })
  expect(total.cost).toBeCloseTo(1.21)
  expect(job.review).toContain("### Review")
  expect(job.review).toContain("- a.py — test added")
  expect(job.notes).toEqual(["Review: 2 blocking points, the session picked up once — fixed: 1, left: 1."])
})

/** The model and the effort of the reader, then of the session picked up. */
async function weights(reviewModel: string) {
  const { run, job, read, handed } = reviewing([outcome({ answer: BLOCKING }), outcome()])
  const runner = { ...run.config.runner, review_model: reviewModel }
  Object.assign(job, { effort: "max", model: "fable" })
  await selfReview({ ...run, config: { ...run.config, runner } }, job, outcome())
  return [read[0]?.model, read[0]?.effort, handed[0]?.model, handed[0]?.effort]
}

it("weighs the review with the ticket's effort only on the ticket's model", async () => {
  expect(await weights("sonnet")).toEqual(["sonnet", "", "opus", "xhigh"])
  expect(await weights("")).toEqual(["opus", "xhigh", "opus", "xhigh"])
})

it("adds nothing to the pull request when nothing is blocking", async () => {
  const { run, job, handed } = reviewing([outcome({ answer: "REVIEW: ok", cost: 0.01 })])
  expect((await selfReview(run, job, outcome({ cost: 1 }))).cost).toBeCloseTo(1.01)
  expect([handed, job.review, job.notes]).toEqual([[], "", ["Review: nothing blocking."]])
})

it("changes nothing without a verdict, after a failure, or without a diff", async () => {
  for (const read of [outcome({ answer: "Looking." }), outcome({ ok: false, error: "boom", answer: BLOCKING })]) {
    const { run, job, handed } = reviewing([read])
    expect((await selfReview(run, job, outcome())).ok).toBe(true)
    expect([handed, job.review, job.notes]).toEqual([[], "", []])
  }
  const { run, job, read } = reviewing([], { line: "" })
  const before = outcome()
  expect(await selfReview(run, job, before)).toBe(before)
  expect(read).toEqual([])
})

it("leaves every point when the pick-up does not finish, and the ticket is judged on its own session", async () => {
  const unfinished = outcome({ ok: false, blocked: true, answer: "FIXED: a.py" })
  const { run, job } = reviewing([outcome({ answer: BLOCKING }), unfinished])
  expect(await selfReview(run, job, outcome())).toMatchObject({ ok: true, blocked: false })
  expect(job.review).toContain("did not finish")
  expect(job.review).not.toContain("Fixed:")
  expect(job.notes).toEqual(["Review: 1 blocking point; the session picked up on them did not finish — all left."])
})

it("hands the ticket back when either session was ended from the console", async () => {
  const stopped = outcome({ ok: false, stopped: true, cost: 0.5, answer: BLOCKING })
  for (const sessions of [[stopped], [outcome({ answer: BLOCKING }), stopped]]) {
    const { run, job } = reviewing(sessions)
    expect(await selfReview(run, job, outcome({ cost: 1 }))).toMatchObject({ stopped: true, cost: 1.5 })
    expect([job.review, job.notes]).toEqual(["", []])
  }
})

it("files the session back when the pick-up throws", async () => {
  const { run, job, moved } = reviewing([outcome({ answer: BLOCKING })])
  await expect(selfReview(run, job, outcome())).rejects.toThrow("one session too many")
  expect(moved.at(-1)).toBe("s-ticket → /home/of/sessions")
})

it("says when the diff was cut", async () => {
  const { run, job, read } = reviewing([outcome({ answer: "REVIEW: ok" })], { line: "x".repeat(DIFF_LIMIT) })
  await selfReview(run, job, outcome())
  expect(read[0]).toMatchObject({ cut: true })
  expect(read[0]?.diff).toHaveLength(DIFF_LIMIT)
})

it("is off by the file, and the project has the last word", async () => {
  const { run, job, read } = reviewing([outcome({ answer: "REVIEW: ok" })], { text: "[runner]\nself_review = false\n" })
  const before = outcome()
  expect(await selfReview(run, job, before)).toBe(before)
  expect(read).toEqual([])
  run.settings.setSelfReview(PAGE, "Northwind", true)
  await selfReview(run, job, outcome())
  expect(read).toHaveLength(1)
  const on = { settings: run.settings, config: { ...run.config, runner: { ...run.config.runner, self_review: true } } }
  run.settings.setSelfReview(PAGE, "Northwind", false)
  expect(isReviewed(on, PAGE)).toBe(false)
  run.settings.setSelfReview(PAGE, "Northwind", null)
  expect(isReviewed(on, PAGE)).toBe(true)
})
