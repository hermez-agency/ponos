import { publicId, Question, titleOf } from "@ponos/core"
import { boardJournal, commentTicket, currentPhases, endedRunsOf, StoreError, type TicketRecord, updateTicket } from "@ponos/db"
import { describe, expect, it, vi } from "vitest"

import type { Outcome } from "../src/session/outcome.ts"
import { OUTCOME } from "../src/session/outcome.ts"
import { carriedSession, claimTicket, sessionValue, setColumns, writeResult } from "../src/reports/columns.ts"
import { askedOn, comment, discussionOf, reportTold } from "../src/reports/comments.ts"
import { fail, filed, whyStopped } from "../src/reports/endings.ts"
import { guarded, Unreachable, writeDone } from "../src/reports/guarded.ts"
import { announce, tell } from "../src/reports/tell.ts"
import { SESSION } from "./fake-claude.ts"
import { commentsOn, type Given, open, ready, running, type Running } from "./run-support.ts"
import { machine, reread } from "./support.ts"

const outcome = (given: Partial<Outcome> = {}): Outcome => ({ ...OUTCOME, session: SESSION, ...given })

function scene(values: Partial<TicketRecord> = {}, given: Given = {}) {
  const desk = running(machine(), given)
  const ticket = ready(desk, "The header", "Change it.", { status: "progress", ...values })
  const now = () => reread(desk.board, ticket)
  /** Somebody moves it on the board, behind the run's back. */
  const moved = (status: string) => updateTicket(desk.board, ticket.id, { status })
  return { desk, ticket, now, moved }
}

/** The board refuses what `refuses` says of a write. */
function refusing(desk: Running, refuses: (columns: string[]) => boolean): void {
  const change = desk.ledger.change.bind(desk.ledger)
  vi.spyOn(desk.ledger, "change").mockImplementation((id, values) => {
    if (refuses(Object.keys(values))) throw new StoreError("cost is expected to be a number")
    change(id, values)
  })
}

describe("the ticket's columns", () => {
  it("writes the status alone when the board refuses the rest", () => {
    const { desk, ticket, now } = scene()
    refusing(desk, (columns) => columns.length > 1)
    setColumns(desk, ticket, { status: "review", cost: 3 })
    expect(now()).toMatchObject({ status: "review", cost: 0 })
    expect(desk.said.join()).toContain("writing the status alone")
    expect(ticket.status).toBe("review")
    expect(() => setColumns(desk, ticket, { cost: 1, duration: 2 })).toThrow(StoreError)
  })

  it("leaves a status moved meanwhile alone, and still writes the work", () => {
    const { desk, ticket, now, moved } = scene()
    moved("done")
    setColumns(desk, ticket, { status: "review", cost: 0.42 })
    expect(now()).toMatchObject({ status: "done", cost: 0.42 })
    expect(ticket.status).toBe("done")
    expect(desk.said.join()).toContain("moved to done")
    expect(boardJournal(desk.board)).toMatchObject([{ what: "conflict", page: ticket.id, detail: expect.stringContaining("review") }])
  })

  it("writes nothing when the status was all there was to write", () => {
    const { desk, ticket, now, moved } = scene()
    moved("ready")
    const change = vi.spyOn(desk.ledger, "change")
    setColumns(desk, ticket, { status: "blocked" })
    expect(change).not.toHaveBeenCalled()
    expect(now().status).toBe("ready")
  })

  it("refuses the whole claim on a ticket moved meanwhile", () => {
    const { desk, ticket, now, moved } = scene({ status: "ready" })
    moved("cancelled")
    expect(claimTicket(desk, ticket, { status: "progress", agent: "ponos@laptop" })).toBe(false)
    expect(now()).toMatchObject({ status: "cancelled", agent: "" })
  })

  it("starts the ticket's phase with its claim, and ends it with its next move", () => {
    const { desk, ticket } = scene({ status: "ready" })
    expect(claimTicket(desk, ticket, { status: "progress" })).toBe(true)
    expect(currentPhases(desk.board).get(ticket.id)?.phase).toBe("starting")
    setColumns(desk, ticket, { status: "review" })
    expect(currentPhases(desk.board).has(ticket.id)).toBe(false)
  })

  it("writes nothing in a dry run, and takes every claim", () => {
    const { desk, ticket, now } = scene({}, { dryRun: true })
    const before = now()
    setColumns(desk, ticket, { status: "done" })
    comment(desk, ticket, "Done.")
    expect(claimTicket(desk, ticket, { status: "progress" })).toBe(true)
    expect(writeResult(desk, ticket, "A text.")).toBe(false)
    tell(desk, ticket, { event: "done", verdict: "read", body: "x" })
    announce(desk, "x", "y")
    expect(now()).toEqual(before)
    expect([commentsOn(desk, ticket), desk.shown, desk.rung]).toEqual([[], [], []])
  })

  it("empties the cause of a stop when the ticket leaves blocked, and only then", () => {
    const { desk, ticket, now } = scene({ status: "blocked", block: "session.question" })
    setColumns(desk, ticket, { status: "blocked" })
    expect(now().block).toBe("session.question")
    setColumns(desk, ticket, { status: "ready" })
    expect(now()).toMatchObject({ status: "ready", block: "" })
  })

  it("links the session to where it ran", () => {
    const { desk } = scene()
    desk.config = { ...desk.config, runner: { ...desk.config.runner, session_host: "me@vps", workspace_root: "/srv" } }
    expect(sessionValue(desk, SESSION, "/srv/work")).toBe(`ponos://session/${SESSION}?cwd=/srv/work&host=me@vps`)
    expect(sessionValue(desk, SESSION, "")).toContain("cwd=/srv&")
  })

  it("carries on the session of a ticket waiting for credit, and no other", () => {
    const { ticket } = scene()
    const carried = (session: string, waiting = true) => carriedSession({ ...ticket, session, waiting })
    expect(carried(` ${SESSION} `)).toBe(SESSION)
    expect(carried(`ponos://session/${SESSION}/?cwd=/srv/work`)).toBe(SESSION)
    expect(carried("https://claude.ai/chat/not-a-session")).toBe("")
    expect([carried(""), carried(SESSION, false)]).toEqual(["", ""])
  })

  it("keeps a result masked, and once", () => {
    const { desk, ticket, now } = scene()
    desk.masking.remember("a-key-of-the-vault")
    expect(writeResult(desk, ticket, "The key is a-key-of-the-vault.")).toBe(true)
    expect(now().result).not.toContain("a-key-of-the-vault")
    expect(writeResult(desk, ticket, "The key is a-key-of-the-vault.")).toBe(false)
  })
})

const CHOICE =
  "🙋 Blocked — the brief is written\nTwo headers fit the page.\nWhich one goes on the home page?\n" +
  "1. The dark one · 2. The light one\n\nThe worktree is kept."

const say = (desk: Running, ticket: TicketRecord, author: string, ...texts: string[]) => {
  for (const text of texts) commentTicket(desk.board, ticket.id, text, { author })
}

const refuse = () => {
  throw new StoreError("not today")
}

const mute = (desk: Running) => {
  vi.spyOn(desk.ledger, "comment").mockImplementation(refuse)
  vi.spyOn(desk.ledger, "comments").mockImplementation(refuse)
}

describe("what is said on the page", () => {
  it("survives a board that refuses comments, and says so", () => {
    const { desk, ticket } = scene()
    mute(desk)
    comment(desk, ticket, "Done.")
    expect(discussionOf(desk, ticket)).toEqual([])
    expect(askedOn(desk, ticket.id)).toBeNull()
    expect(desk.said).toEqual(["    ! the board refused the comment: not today", "    ! comments not readable: not today"])
  })

  it("says who spoke, and reads an option as what it names", () => {
    const { desk, ticket } = scene()
    say(desk, ticket, "you", "The header   takes\ntoo much room.")
    say(desk, ticket, "ponos", CHOICE, "Looking   at it.")
    say(desk, ticket, "you", "2")
    expect(discussionOf(desk, ticket)).toEqual([
      "the ticket's author: The header takes too much room.",
      "a previous run: 🙋 Blocked — the brief is written Two headers fit the page. — asked: " +
        "Which one goes on the home page? (options: 1. The dark one; 2. The light one)",
      "answered in the comments, by us: Looking at it.",
      "the ticket's author: 2 (read as: option 2, “The light one”)",
    ])
    expect(askedOn(desk, ticket.id)?.options).toEqual(["The dark one", "The light one"])
  })

  it("keeps the newest comments within its budget", () => {
    const many = scene()
    say(many.desk, many.ticket, "you", ...Array.from({ length: 15 }, (_, n) => `remark ${n}`))
    expect(discussionOf(many.desk, many.ticket)).toHaveLength(10)
    expect(discussionOf(many.desk, many.ticket).at(-1)).toContain("remark 14")
    const long = scene()
    say(long.desk, long.ticket, "you", ...["a", "b", "c"].map((letter) => letter.repeat(900)))
    expect(discussionOf(long.desk, long.ticket).map((line) => line.at(-1))).toEqual(["b", "c"])
  })

  it("carries a report without a question as its first two lines", () => {
    const report = "✅ To review — 3 commits\nThe header is gone.\n\nhttps://github.com/x/y/pull/4"
    expect(reportTold(report)).toBe("✅ To review — 3 commits The header is gone.")
  })
})

const PHONE = '[notify]\nevents = ["blocked"]\n[notify.telegram]\nchat = "42"\n'
const secrets = { PONOS_TELEGRAM_TOKEN: "123:abc" }

describe("what reaches you", () => {
  it("tells the screen, the bell and the phone the same event", () => {
    const { desk, ticket } = scene({}, { text: PHONE, secrets })
    const link = desk.ledger.page(ticket.id).url
    const told = { project: "Clone", summary: "It is drawn.", result: "# The header\n\nIt is blue." }
    tell(desk, ticket, { event: "blocked", verdict: "blocked", body: "Which blue?", ask: true, ...told })
    const [shown] = desk.shown
    expect(shown).toMatchObject({ urgent: true, warning: false, link })
    expect(shown?.text).toContain("It is drawn.")
    expect(desk.sent).toHaveLength(1)
    const lines = desk.sent[0]?.split("\n") ?? []
    expect(lines[0]).toContain(`${titleOf(ticket)}${publicId(ticket) ? ` (${publicId(ticket)})` : ""}`)
    expect([lines[1], lines.at(-1)]).toEqual(["Which blue?", link])
    expect(desk.sent[0]).toContain("The header")
    // An event nobody asked for stops at the screen.
    tell(desk, ticket, { event: "done", verdict: "merged", body: "x" })
    expect([desk.sent.length, desk.shown.length]).toEqual([1, 2])
  })

  it("says something about the runner whatever the events asked for", () => {
    const { desk } = scene({}, { text: PHONE, secrets })
    announce(desk, "Out of credit", "Until 15:00.")
    expect(desk.sent).toEqual(["⏸️ Out of credit\nUntil 15:00."])
    expect(desk.shown).toEqual([{ title: "Out of credit", text: "Until 15:00." }])
  })
})

describe("the endings that are not a result", () => {
  it("names a session that stopped by what cut it short", () => {
    const { desk } = scene({}, { text: "[budget]\nper_ticket_usd = 2.0\n" })
    const why = (given: Partial<Outcome>, code = "session.question") => whyStopped(desk, outcome(given), code)
    expect(why({ killed: "SIGKILL" })).toMatchObject({ code: "session.killed", detail: expect.stringContaining("SIGKILL") })
    expect(why({ overBudget: true })).toMatchObject({ code: "session.over-budget", reason: expect.stringContaining("2") })
    expect(why({ network: true, error: "ECONNRESET" })).toMatchObject({ code: "session.network", detail: "ECONNRESET" })
    expect(why({ blocked: true, summary: "The key is missing.", error: "exit 1" })).toMatchObject({
      code: "session.question",
      detail: "The key is missing.",
    })
    expect(why({ error: "exit 1" }, "session.no-answer").detail).toBe("exit 1")
  })

  it("refuses a cause the catalogue does not know, before anything is written", () => {
    const { desk, ticket, now } = scene()
    const before = now()
    expect(() => fail(desk, ticket, { code: "no.such-code", reason: "Failed" })).toThrow("no such block code")
    expect([now(), desk.shown]).toEqual([before, []])
  })

  it("files a blocked session under the cause it named itself", () => {
    const { desk, ticket, now } = scene()
    const question = Question.parse({ ask: "Run the command?", code: "access.sudo" })
    const stop = { code: "session.question", reason: "It takes root", blocked: true, question }
    expect(fail(desk, ticket, stop)).toMatchObject({ code: "access.sudo", status: "blocked" })
    expect(now()).toMatchObject({ status: "blocked", block: "access.sudo" })
    expect(commentsOn(desk, ticket)[0]).toContain("Run the command?")
  })

  it("makes a page that stopped a browser a cause of its own, and tells the phone where", () => {
    const { desk, ticket, now } = scene({}, { text: `[runner]\nlanguage = "fr"\n${PHONE}`, secrets })
    const question = Question.parse({
      ask: "Passe le CAPTCHA, puis réponds « fait ».",
      why: "LinkedIn demande un CAPTCHA",
      category: "browser",
      profile: "hermez",
      url: "https://www.linkedin.com/checkpoint/x",
    })
    fail(desk, ticket, { code: "session.question", reason: "x", detail: "résumé autrement", blocked: true, question })
    expect(commentsOn(desk, ticket)[0]?.split("\n").slice(1, 3)).toEqual([
      "Navigateur bloqué : LinkedIn demande un CAPTCHA",
      "Dans le navigateur : profil `hermez`, page https://www.linkedin.com/checkpoint/x",
    ])
    expect(commentsOn(desk, ticket)[0]).not.toContain("résumé autrement")
    expect(desk.sent[0]).toContain("profil `hermez`")
    expect(now().block).toBe("access.browser")
  })

  it("blocks on the runner's own question, with the detail it leaves out", () => {
    const { desk, ticket } = scene()
    fail(desk, ticket, { code: "publish.failed", reason: "It was not sent", detail: "exit 1", blocked: true, note: "Kept in /x." })
    const [said] = commentsOn(desk, ticket)
    expect(said?.split("\n\n").slice(1)).toEqual(["exit 1", "Kept in /x."])
    fail(desk, ticket, { code: "publish.failed", reason: "x", detail: "Which one?", blocked: true, question: "Which one?" })
    expect(commentsOn(desk, ticket)[1]?.match(/Which one\?/g)).toHaveLength(1)
  })

  it("writes what a failed session cost, and says where to look", () => {
    const { desk, ticket, now } = scene()
    const ended = outcome({ seconds: 95.04, cost: 0.12345, log: "/logs/x.jsonl", error: "exit 1" })
    const job = { sessionHome: "" } as Parameters<typeof filed>[1]
    const note = filed(desk, job, ended, "Kept.")
    expect(note).toContain(`claude --resume ${SESSION}`)
    const said = fail(desk, ticket, { code: "session.killed", reason: "It died", detail: "exit 1", note, outcome: ended })
    expect(said).toEqual({
      ticket: "The header",
      id: ticket.id,
      status: "failed",
      reason: "It died",
      code: "session.killed",
      seconds: 95,
      cost_usd: 0.12345,
    })
    expect(now()).toMatchObject({ status: "blocked", duration: 1.6, cost: 0.123 })
    expect(desk.shown[0]).toMatchObject({ warning: true, urgent: false })
  })
})

describe("one ticket's work", () => {
  it("fails that ticket alone, with what it threw", async () => {
    const { desk, ticket, now } = scene()
    const result = await guarded(desk, ticket, () => Promise.reject(new TypeError("no such thing")))
    expect(result).toMatchObject({ status: "failed", code: "runner.crashed" })
    expect(now()).toMatchObject({ status: "blocked", block: "runner.crashed" })
    expect(commentsOn(desk, ticket)[0]).toContain("TypeError: no such thing")
  })

  it("is still a result when the failure cannot be written", async () => {
    const { desk, ticket } = scene()
    vi.spyOn(desk.ledger, "change").mockImplementation(() => {
      throw new Error("the board is down")
    })
    expect(await guarded(desk, ticket, () => Promise.reject(new TypeError("no such thing")))).toEqual({
      ticket: "The header",
      id: ticket.id,
      status: "failed",
      reason: "TypeError: no such thing",
      code: "runner.crashed",
    })
    expect(desk.said.join()).toContain("could not be written: the board is down")
  })

  it("marks nothing when the network went away under it, and hands anything else back", async () => {
    const { desk, ticket, now } = scene()
    const before = now()
    expect(await guarded(desk, ticket, () => Promise.reject(new Unreachable("no such host")))).toBeNull()
    expect([now(), commentsOn(desk, ticket)]).toEqual([before, []])
    expect(desk.said.join()).toContain("unreachable")
    expect(await guarded(desk, ticket, () => Promise.resolve("a job"))).toBe("a job")
  })

  it("closes the run on what the ticket came to, and keeps the last report that did work", async () => {
    const { desk, ticket, now } = scene()
    const done = { ticket: "The header", id: ticket.id, status: "done", merged: "https://github.com/x/y/pull/1" }
    open(desk, ticket, { summary: "The header is blue.", answer: "I made it blue." })
    await guarded(desk, ticket, () => Promise.resolve(done))
    expect(desk.journals.size).toBe(0)
    expect(now().journal).toContain("The header is blue.")
    open(desk, ticket, { summary: "Half-way." })
    await guarded(desk, ticket, () => Promise.resolve({ ...done, status: "waiting", merged: "", reason: "out of credit" }))
    expect(now().journal).toContain("The header is blue.")
    expect(now().journal).not.toContain("Half-way.")
    expect(endedRunsOf(desk.board, ticket.id).map((run) => [run.status, run.reason])).toEqual([
      ["done", "https://github.com/x/y/pull/1"],
      ["waiting", "out of credit"],
    ])
  })

  it("loses nothing but the part when the page refuses it, unless it is the deliverable", () => {
    const { desk, ticket } = scene()
    vi.spyOn(desk.ledger, "replaceSection").mockImplementation(() => {
      throw new StoreError("locked")
    })
    expect(writeDone(desk, ticket, "A report.")).toBe(0)
    expect(desk.said.join()).toContain("was not written: locked")
    expect(() => writeDone(desk, ticket, "A report.", { strict: true })).toThrow("locked")
  })
})
