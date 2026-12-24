import { keepReview, reviewRow, StoreError, updateTicket } from "@ponos/db"
import { describe, expect, it } from "vitest"

import type { Desk } from "../src/desk.ts"
import {
  answerReviews,
  collect,
  describeThreads,
  followReviews,
  isHuman,
  MARKER,
  mentions,
  pullRequestAt,
  replies,
  reviewBrief,
} from "../src/reviews.ts"
import { type Answer, desk, fake, machine, newTicket, reread } from "./support.ts"

const URL = "https://github.com/o/r/pull/12"
const START = { review_id: 0, comment_id: 0 }

const comment = (id: number, body: string, more: Record<string, unknown> = {}) => ({
  id,
  body,
  path: "a.py",
  line: 4,
  diff_hunk: Array.from({ length: 10 }, (_, n) => `line ${n}`).join("\n"),
  user: { login: "salva", type: "User" },
  ...more,
})
const BOT = { user: { login: "dep[bot]", type: "Bot" } }
const REQUEST = { id: 5, state: "CHANGES_REQUESTED", body: "", user: { login: "r" } }

it("hears the mention only where it opens a comment", () => {
  for (const said of ["@ponos fix this", "  @Ponos, fix", "@ponos"]) expect(mentions(said, "@ponos"), said).toBe(true)
  for (const said of ["@ponos-ci look", "@ponosé", "ask @ponos"]) expect(mentions(said, "@ponos"), said).toBe(false)
  expect(mentions("@ponos", "")).toBe(false)
})

it("takes neither a bot nor the runner's own words for a person", () => {
  expect(isHuman(comment(1, "ok"))).toBe(true)
  expect(isHuman(comment(1, "ok", { user: { login: "copilot[bot]" } }))).toBe(false)
  expect(isHuman(comment(1, "ok", { user: { login: "x", type: "Bot" } }))).toBe(false)
  expect(isHuman(comment(1, `${MARKER}\n@ponos done`))).toBe(false)
})

it("brings the line comments of a review requesting changes, and a mention alone", () => {
  const comments = [
    comment(14, "old", { pull_request_review_id: 5, in_reply_to_id: 10 }),
    comment(10, "rename", { pull_request_review_id: 5 }),
    comment(11, "nice"),
    comment(12, "@ponos use a constant"),
    comment(13, "@ponos hidden", BOT),
  ]
  const written = { reviews: [REQUEST], comments }
  const found = collect(written, { since: START, mention: "@ponos" })
  expect(found.map(({ id, root }) => [id, root])).toEqual([["10", 10], ["12", 12], ["14", 10]])
  expect(collect(written, { since: { review_id: 5, comment_id: 14 }, mention: "@ponos" })).toEqual([])
  const others = collect(written, { since: START, mention: "@ponos", known: ["10"] })
  expect(others.map(({ id }) => id)).toEqual(["12", "14"])
})

const review = (id: number, body: string, more = {}) => {
  return { id, state: "COMMENTED", body, user: { login: "r" }, ...more }
}

it("does not take a plain review for a request, but hears a mention in its body", () => {
  const reviews = [review(6, "looks good"), review(7, "@ponos add tests"), review(8, "@ponos x", BOT)]
  const found = collect({ reviews, comments: [] }, { since: START, mention: "@ponos" })
  expect(found).toEqual([expect.objectContaining({ id: "review-7", root: 0, state: "mention" })])
  expect(describeThreads(found)).toBe("[review-7] @r — (the review)\n@ponos add tests")
})

it("reads the replies by id, and keeps the end of a diff", () => {
  const said = replies("Done.\nREPLY 10: renamed\n`REPLY review-7: nothing to do`\nRESULT: ok — x")
  expect([...said]).toEqual([["10", "renamed"], ["review-7", "nothing to do"]])
  const threads = collect({ reviews: [], comments: [comment(12, "@ponos go")] }, { since: START, mention: "@ponos" })
  const told = describeThreads(threads)
  expect(told.startsWith("[12] @salva — a.py:4")).toBe(true)
  expect(told).toContain("line 9")
  expect(told).not.toContain("line 2")
  const many = Array.from({ length: 22 }, () => threads).flat()
  expect(describeThreads(many)).toContain("(and 2 more on the pull request)")
})

it("splits an address into its repository and its number", () => {
  expect(pullRequestAt("https://github.com/o/r/pull/12")).toEqual({ repository: "o/r", number: 12 })
  expect(pullRequestAt("https://example.com/x")).toBeNull()
})

// -- the round -------------------------------------------------------------------

const on = (reviews: unknown[], comments: unknown[], state = "OPEN"): Answer[] => [
  { when: "pulls/12/reviews?", out: JSON.stringify(reviews) },
  { when: "pulls/12/comments?", out: JSON.stringify(comments) },
  { when: "pr view", out: state },
]

/** A ticket in review whose pull request was read once, a minute ago and more, up to comment 9. */
function inReview(answers: Answer[], given: Partial<Desk> & { text?: string } = {}) {
  const here = machine()
  const gh = fake(here, "gh", answers)
  const run = desk(here, given)
  const ticket = newTicket(run.board, "The header", { status: "review", pull_request: URL })
  const read = (comment_id = 9) =>
    keepReview(run.board, ticket.id, { url: URL, asked: 0, pending: [], brief: "", review_id: 0, comment_id })
  read()
  const status = () => reread(run.board, ticket).status
  return { gh, run, ticket, read, status, row: () => reviewRow(run.board, ticket.id) }
}

const ASKED = on([], [comment(12, "@ponos use a constant")])

describe("following the reviews", () => {
  it("only sets the marks the first time", async () => {
    const { run, ticket, status, row } = inReview(ASKED)
    updateTicket(run.board, ticket.id, { pull_request: `${URL}/files` })
    const moved = reread(run.board, ticket)
    expect(await followReviews(run, [moved])).toBe(0)
    expect(row()).toMatchObject({ url: `${URL}/files`, comment_id: 12, pending: [] })
    expect(status()).toBe("review")
  })

  it("hands a ticket back with what was asked, and does not ask again within the minute", async () => {
    const { gh, run, ticket, status, row } = inReview(ASKED)
    expect(await followReviews(run, [ticket])).toBe(1)
    expect(status()).toBe("ready")
    expect(run.comments[0]).toContain("1 review comment(s) on GitHub, from @salva")
    expect(row()).toMatchObject({ comment_id: 12, pending: [expect.objectContaining({ id: "12", root: 12 })] })
    expect(reviewBrief(run, ticket)).toContain("[12] @salva — a.py:4")
    const calls = gh.calls().length
    expect(await followReviews(run, [ticket])).toBe(0)
    expect(gh.calls()).toHaveLength(calls)
  })

  it("is not woken by a bot, by the runner, nor by a plain remark, and moves the marks past them", async () => {
    const quiet = [comment(20, "@ponos x", BOT), comment(21, `${MARKER}\n@ponos done`), comment(22, "nice")]
    const { run, ticket, status, row } = inReview(on([{ ...REQUEST, ...BOT, body: "no" }], quiet))
    expect(await followReviews(run, [ticket])).toBe(0)
    expect(status()).toBe("review")
    expect(run.comments).toEqual([])
    expect(row()).toMatchObject({ review_id: 5, comment_id: 22, pending: [] })
  })

  it("reads every page", async () => {
    const full = Array.from({ length: 100 }, (_, n) => comment(100 + n, "nice"))
    const { run, ticket, row } = inReview([
      { when: "comments?per_page=100&page=1", out: JSON.stringify(full) },
      { when: "comments?per_page=100&page=2", out: JSON.stringify([comment(300, "@ponos last")]) },
      ...on([], []),
    ])
    expect(await followReviews(run, [ticket])).toBe(1)
    expect(row()?.comment_id).toBe(300)
  })

  it("leaves a pull request that is not open", async () => {
    for (const state of ["MERGED", "CLOSED", ""]) {
      const { run, ticket, status } = inReview(on([], [comment(12, "@ponos go")], state))
      expect(await followReviews(run, [ticket])).toBe(0)
      expect(status()).toBe("review")
    }
  })

  it("keeps its marks when GitHub does not answer", async () => {
    const { run, ticket, row } = inReview([{ when: "reviews?", out: "[]" }, { when: "comments?", code: 1 }])
    const before = row()
    expect(await followReviews(run, [ticket])).toBe(0)
    expect(row()).toEqual(before)
  })

  it("asks nothing of a dry run, turned off, or for a ticket in hand or without a pull request", async () => {
    const { gh, run, ticket } = inReview(ASKED)
    expect(await followReviews({ ...run, dryRun: true }, [ticket])).toBe(0)
    const runner = { ...run.config.runner, pr_review_comments: false }
    expect(await followReviews({ ...run, config: { ...run.config, runner } }, [ticket])).toBe(0)
    expect(await followReviews({ ...run, claimed: new Set([ticket.id]) }, [ticket])).toBe(0)
    expect(await followReviews(run, [{ ...ticket, pull_request: "" }])).toBe(0)
    expect(gh.calls()).toEqual([])
  })

  it("does not pull back a ticket validated while GitHub was answering, and reads it again later", async () => {
    const { run, ticket, status, row } = inReview(ASKED)
    updateTicket(run.board, ticket.id, { status: "validated" })
    expect(await followReviews(run, [ticket])).toBe(0)
    expect(status()).toBe("validated")
    expect(row()?.comment_id).toBe(9)
  })

  it("forgets what it handed over when the board refuses it", async () => {
    const { run, ticket, row } = inReview(ASKED)
    const before = row()
    const refusing = (error: Error): Desk => ({
      ...run,
      set: () => {
        throw error
      },
    })
    expect(await followReviews(refusing(new StoreError("no")), [ticket])).toBe(0)
    expect(row()).toEqual(before)
    expect(run.said.join()).toContain("was not handed back for its review — no")
    await expect(followReviews(refusing(new Error("away")), [ticket])).rejects.toThrow("away")
    expect(row()).toEqual(before)
  })
})

/** A ticket handed back for three threads: two on lines, and the body of the review. */
async function asked(answers: Answer[]) {
  const both = [comment(12, "@ponos a"), comment(14, "b", { pull_request_review_id: 5, in_reply_to_id: 10 })]
  const held = inReview([...answers, ...on([{ ...REQUEST, body: "All of it" }], both)])
  expect(await followReviews(held.run, [held.ticket])).toBe(1)
  const posted = () => held.gh.calls().map(({ args }) => args.join(" ")).filter((said) => said.includes(MARKER))
  return { ...held, posted }
}

describe("answering the threads", () => {
  it("posts the session's words where each was asked, its own for the rest, and only once", async () => {
    const { run, ticket, row, posted } = await asked([{ when: "POST" }, { when: "pr comment" }])
    const done = { answer: "REPLY 12: used one\nRESULT: ok — x", changed: true }
    expect(await answerReviews(run, ticket, done)).toBe(3)
    const mine = run.voice.say("pr-review-reply-done")
    expect(posted()).toEqual([
      `api -X POST repos/o/r/pulls/12/comments/12/replies -f body=${MARKER}\nused one`,
      `api -X POST repos/o/r/pulls/12/comments/10/replies -f body=${MARKER}\n${mine}`,
      `pr comment ${URL} --body ${MARKER}\n${mine}`,
    ])
    expect(row()).toMatchObject({ pending: [], brief: "" })
    expect(reviewBrief(run, ticket)).toBe("")
    expect(await answerReviews(run, ticket, done)).toBe(0)
  })

  it("says why nothing changed, and keeps a reply GitHub refused", async () => {
    const refused = { when: "comments/12/", code: 1, err: "gone" }
    const { run, ticket, row, posted } = await asked([refused, { when: "POST" }, { when: "pr comment" }])
    expect(await answerReviews(run, ticket, { answer: "", changed: false, why: "already so" })).toBe(2)
    expect(posted()[0]).toContain("Nothing changed: already so")
    expect(run.said.join("\n")).toContain("reply to 12 not posted: gone")
    expect(row()?.pending).toEqual([expect.objectContaining({ id: "12" })])
    expect(reviewBrief(run, ticket)).not.toBe("")
  })

  it("posts nothing in a dry run", async () => {
    const { run, ticket, posted } = await asked([])
    expect(await answerReviews({ ...run, dryRun: true }, ticket, { answer: "", changed: true })).toBe(0)
    expect(posted()).toEqual([])
  })
})
