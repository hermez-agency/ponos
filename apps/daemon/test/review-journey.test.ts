/** A pull request reviewed on GitHub, worked again: the cases of `tests/functional.py`. */

import { reviewRow } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { pass } from "../src/pass.ts"
import { MARKER } from "../src/reviews.ts"
import { bench, type Bench, type BenchOptions, coded, DONE, pulls, serving, sessions } from "./bench.ts"
import { type Play, until } from "./fake-claude.ts"
import { sh } from "./support.ts"

vi.setConfig({ testTimeout: 60_000 })

const reviewer = (login = "ana", type = "User") => ({ login, type })
const line = (id: number, body: string, more: object = {}) => ({
  id,
  body,
  path: "src/a.py",
  line: 3,
  diff_hunk: "@@ -1,2 +1,3 @@\n x = 1\n+y = 2",
  pull_request_review_id: 0,
  user: reviewer(),
  ...more,
})
const REQUEST = { id: 11, state: "CHANGES_REQUESTED", body: "", user: reviewer() }
const HANDED = "Review comments left on GitHub"
/** A session that answers each thread, after a commit or without one. */
const answering = (ids: number[], said: string, work: Play = {}): Play => ({
  ...coded(),
  cases: [{ when: HANDED, ...work, answer: `${ids.map((id) => `REPLY ${id}: ${said}`).join("\n")}\n\n${DONE}` }],
})

/** A ticket delivered as a pull request, whose reviews were read once: that reading only sets the marks. */
async function inReview(options: BenchOptions = {}) {
  const at = bench({ play: coded(), ...options })
  const ticket = at.ticket("Fix the header")
  await pass(at.run)
  await pass(at.make())
  expect(at.now(ticket).status).toBe("review")
  expect(sessions(at)).toBe(1)
  return { at, ticket }
}
let minutes = 0
/** What somebody writes there, and the minute between two readings gone by. */
function wrote(at: Bench, { reviews = [], lines = [] }: { reviews?: object[]; lines?: object[] }) {
  at.gh.change((hub) => {
    for (const pull of Object.values(hub.pulls)) Object.assign(pull, { reviews, lines })
  })
  minutes += 2
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + minutes * 60_000)
  return pass(at.make()).finally(() => vi.restoreAllMocks())
}
const repliesOn = (at: Bench) => pulls(at).flatMap(({ replies }) => replies)
const handed = (at: Bench) => at.claude.seen().filter(({ prompt }) => prompt.includes(HANDED))

test("a review requesting changes runs the ticket once more, and each thread is answered", async () => {
  const { at, ticket } = await inReview()
  at.claude.play(answering([21, 22], "fixed in reviewed.md", { writes: { "reviewed.md": "yes\n" }, commits: "Take the review" }))
  const lines = [line(21, "Rename this.", { pull_request_review_id: 11 }), line(22, "And this too.", { pull_request_review_id: 11, line: 9 })]
  expect(await wrote(at, { reviews: [REQUEST], lines })).toMatchObject([{ id: ticket.id, status: "done" }])
  expect(at.now(ticket).status).toBe("review")
  expect(handed(at)).toHaveLength(1)
  for (const said of ["[21] @ana — src/a.py:3", "[22] @ana — src/a.py:9", "+y = 2", "Rename this."]) expect(handed(at)[0]?.prompt).toContain(said)
  expect(sh(at.remote, "show", `${pulls(at)[0]?.branch}:reviewed.md`)).toBe("yes")
  expect(pulls(at)).toHaveLength(1)
  expect(repliesOn(at).map(({ to }) => to).toSorted()).toEqual(["21", "22"])
  for (const { body } of repliesOn(at)) {
    expect(body.startsWith(MARKER)).toBe(true)
    expect(body).toContain("fixed in reviewed.md")
  }

  // Read back, the runner's own answers wake nothing.
  const own = line(23, `${MARKER}\n@ponos fixed`, { in_reply_to_id: 21 })
  expect(await wrote(at, { reviews: [REQUEST], lines: [...lines, own] })).toEqual([])
  expect([handed(at).length, at.now(ticket).status]).toEqual([1, "review"])
})

test("a comment that opens on the mention runs it, and the others do not", async () => {
  const { at, ticket } = await inReview()
  const others = [
    line(31, "Nice, thank you."),
    line(32, "@ponos-ci look", { user: reviewer("ci") }),
    line(33, "@ponos fix it", { user: reviewer("copilot[bot]", "Bot") }),
    line(34, "I thought of @ponos for that."),
  ]
  await wrote(at, { lines: others })
  expect([sessions(at), at.now(ticket).status]).toEqual([1, "review"])

  at.claude.play(answering([35], "done", { writes: { "constant.md": "c\n" }, commits: "Use a constant" }))
  await wrote(at, { lines: [...others, line(35, "@ponos Use a constant here.")] })
  expect(sessions(at)).toBe(2)
  expect(handed(at)[0]?.prompt).toContain("Use a constant here.")
  expect(repliesOn(at).map(({ to }) => to)).toEqual(["35"])
  expect(at.now(ticket).status).toBe("review")
})

test("a review that needs no change is answered in its threads, without a commit", async () => {
  const { at, ticket } = await inReview()
  at.claude.play(answering([41], "nothing to change: a dict would lose the order"))
  await wrote(at, { lines: [line(41, "@ponos why not a dict?")] })
  expect(repliesOn(at)).toMatchObject([{ to: "41", body: expect.stringContaining("nothing to change") }])
  expect([sessions(at), at.now(ticket).status]).toEqual([2, "review"])
  expect(sh(at.remote, "log", "--format=%s", `main..${pulls(at)[0]?.branch}`)).toBe("Add new.txt")
})

test("reviews are left alone when the setting is off", async () => {
  const { at, ticket } = await inReview({ runner: { pr_review_comments: false } })
  await wrote(at, { lines: [line(51, "@ponos fix it")] })
  expect([sessions(at), at.now(ticket).status]).toEqual([1, "review"])
})

test("the loop reads them too", async () => {
  const at = bench({ play: coded() })
  const ticket = at.ticket("Fix the header")
  serving(at)
  // The reading that sets the marks.
  await until(() => at.now(ticket).status === "review" && reviewRow(at.board, ticket.id) !== null)
})
