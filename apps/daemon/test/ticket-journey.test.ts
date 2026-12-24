/**
 * A ticket taken off a throwaway board, prepared, played by the fake `claude` and handed back:
 * once by this code, once by the Python, each on its own machine. What is on the ticket, what
 * reaches the screen and what reaches the phones are the same.
 */

import { existsSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import { extractResult, pageReport, type StreamEvent, trim } from "@ponos/core"
import { type Database, endedRunsOf, getTicket, type HistoryEntry, privateDir, type TicketRecord } from "@ponos/db"
import { expect, it, vi } from "vitest"

import { measures } from "../src/delivery/cost.ts"
import { prepare } from "../src/preparation.ts"
import type { PreparedJob } from "../src/preparation/desk.ts"
import { sessionValue, setColumns, writeResult } from "../src/reports/columns.ts"
import { comment } from "../src/reports/comments.ts"
import { fail, filed, whyStopped } from "../src/reports/endings.ts"
import { guarded, writeDone } from "../src/reports/guarded.ts"
import { tell } from "../src/reports/tell.ts"
import type { Outcome } from "../src/session/outcome.ts"
import { paid } from "../src/session/paid.ts"
import { relocate } from "../src/session/transcripts.ts"
import { fakeClaude, type Play } from "./fake-claude.ts"
import { python } from "./python.ts"
import { open, ready, running, type Running } from "./run-support.ts"
import { board, config, fake, type Machine, machine } from "./support.ts"

const TEXT = '[runner]\nlanguage = "fr"\n[notify.telegram]\nchat = "42"\n'
const ID = "7c".repeat(16)

interface Case {
  mission?: string
  play: Play
  /** What `npm whoami` answers on standard error; it succeeds without. */
  npm?: string
}

/** Both start from the same machine: the same board, the same `claude`, the same `npm`. */
function start({ mission = "Dire ce que coûte le shader.", npm, play }: Case) {
  const on = machine()
  fakeClaude(on, play)
  fake(on, "npm", [{ when: "", ...(npm !== undefined && { code: 1, err: npm }) }])
  const held = board(on)
  const file = config(on, TEXT, { PONOS_TELEGRAM_TOKEN: "123:abc" })
  const ticket = ready({ board: held }, "Le coût du shader", mission, { id: ID, kind: "writing" })
  return { on, held, file, ticket }
}

/**
 * The road of a text, of which only the session and its deliverable are written here: they are
 * `execution.py`'s, and PON-876's. Everything said about them is `reports/`'s.
 */
async function document(desk: Running, job: PreparedJob): Promise<HistoryEntry> {
  const { ticket, workdir } = job
  const run = open(desk, ticket)
  const { log, model, session } = job
  privateDir(workdir)
  const onEvent = (event: StreamEvent) => run.run.event(event)
  const outcome = await paid(desk, ticket.id, { prompt: job.body, cwd: workdir, log, session, model, onEvent })
  if (relocate(session, desk.config.runner.workspace_root)) job.sessionHome = desk.config.runner.workspace_root
  const { answer, caveats, summary } = outcome
  Object.assign(run, { answer, summary, caveats })
  const file = join(workdir, "ANSWER.md")
  const content = existsSync(file) ? trim(readFileSync(file, "utf8")) : extractResult(answer).result
  return outcome.ok && content ? written(desk, job, outcome, content) : stopped(desk, job, outcome, content)
}

function written(desk: Running, { project, sessionHome, ticket, workdir }: PreparedJob, outcome: Outcome, content: string): HistoryEntry {
  const { voice } = desk
  const { answer, caveats, cost, seconds, session, summary } = outcome
  writeResult(desk, ticket, content, { strict: true })
  writeDone(desk, ticket, pageReport(voice, { status: "done", summary, answer }), { strict: true })
  rmSync(workdir, { recursive: true })
  const at = sessionValue(desk, session, sessionHome)
  setColumns(desk, ticket, { agent: desk.agentLabel, session: at, ...measures(outcome), status: "done" })
  const blocks = content.split("\n\n").filter((part) => trim(part)).length
  const facts = [voice.say("in-the-page"), voice.count(blocks, "block"), ...voice.spent(seconds, cost)]
  const brief = voice.brief(summary)
  comment(desk, ticket, voice.report(voice.verdict("read", ...facts), brief, ...voice.caveats(caveats)))
  const body = voice.report(voice.facts(...facts), brief)
  tell(desk, ticket, { event: "done", verdict: "read", body, project: project.name, summary, result: content })
  const ended = { status: "done", project: project.name, kind: "document", blocks, session }
  return { ticket: ticket.title, id: ticket.id, ...ended, seconds: Number(seconds.toFixed(1)), cost_usd: cost }
}

function stopped(desk: Running, job: PreparedJob, outcome: Outcome, content: string): HistoryEntry {
  const { voice } = desk
  const { blocked, killed, ok, question, summary } = outcome
  const why = whyStopped(desk, outcome, blocked ? "session.question" : content ? "session.killed" : "session.no-answer")
  const detail = !content && ok ? voice.say("no-answer-detail", { summary }) : why.detail
  return fail(desk, job.ticket, {
    ...why,
    detail,
    blocked: blocked || !content || killed !== "",
    question: killed ? voice.say("session-killed-question") : (question ?? detail),
    note: filed(desk, job, outcome, voice.say("workdir-kept", { path: job.workdir })),
    outcome,
  })
}

const said = (job: PreparedJob) => {
  const { body, branch, chosen, comments, delivers, kind, model, notes, workdir } = job
  return { kind, model, chosen, branch, workdir, body, comments, notes, delivers }
}

async function ours(given: Case) {
  const { on, held, file, ticket } = start(given)
  const desk = running(on, { board: held, config: file })
  let prepared: ReturnType<typeof said> | null = null
  let result = (await guarded(desk, ticket, () => prepare(desk, ticket))) as PreparedJob | HistoryEntry | null
  if (result && "workdir" in result) {
    const job = result as PreparedJob
    // Before it runs: the outcome adds its own notes.
    prepared = { ...said(job), notes: [...job.notes] }
    result = await guarded(desk, ticket, () => document(desk, job))
  }
  return seen(on, held, { job: prepared, result, shown: desk.shown.map(({ pullRequest, ...one }) => ({ ...one, pull_request: pullRequest })), sent: desk.sent })
}

function theirs(given: Case) {
  const { on, held, file, ticket } = start(given)
  vi.stubEnv("PONOS_TELEGRAM_TOKEN", "123:abc")
  const told = python("ticket", { config: file.path, ticket: ticket.id }) as Told
  return seen(on, held, told)
}

interface Told {
  job: ReturnType<typeof said> | null
  result: unknown
  shown: unknown[]
  sent: string[]
}

/** All a ticket's run leaves behind, without what no two runs share: a folder, a session, a date, a second. */
function seen(on: Machine, held: Database, told: Told) {
  const { agent, created_at: _, duration: __, edited_at: ___, ...row } = getTicket(held, ID) as TicketRecord
  const runs = endedRunsOf(held, ID).map(({ status, reason, report }) => ({ status, reason, report }))
  const spoken = running(on, { board: held }).ledger.comments(ID).map(({ author, text }) => [author, text])
  const shared = JSON.stringify({ ...told, row: { ...row, claimed: agent !== "" }, runs, spoken })
    .replaceAll(on.root, "/home")
    .replaceAll(/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/g, "<session>")
    .replaceAll(/\d{8}-\d{6}/g, "<date>")
    .replaceAll(/\d{4}-\d\d-\d\d \d\d:\d\d/g, "<date>")
    .replaceAll(/"seconds":[\d.]+/g, '"seconds":0')
  return JSON.parse(shared) as Told & { row: TicketRecord; runs: unknown[]; spoken: string[][] }
}

const TEXT_OF_IT = "Il coûte 12 % d'un cœur.\n\nLe retirer.\n"
const ANSWER = "Voilà.\nCAVEAT: mesuré une fois\nRESULT: ok — le shader coûte 12 % d'un cœur"
const QUESTION =
  "DONE: mesuré\nWHY: deux pages l'emploient\nCATEGORY: question\nQUESTION: Laquelle garder ?\nMODE: choice\nOPTION: L'accueil\nOPTION: Les réglages\nRESULT: blocked — il faut choisir une page"

it.each<[string, Case, { status: string; block: string }]>([
  ["a success", { play: { answer: ANSWER, writes: { "ANSWER.md": TEXT_OF_IT } } }, { status: "done", block: "" }],
  ["a question", { play: { answer: QUESTION } }, { status: "blocked", block: "session.question" }],
  ["a failure", { play: { stderr: "boom\n", code: 3 } }, { status: "blocked", block: "session.no-answer" }],
  [
    "a missing access",
    { play: {}, mission: "Publier.\n\nAccès requis : npm", npm: "npm error code ENEEDAUTH" },
    { status: "blocked", block: "access.credentials" },
  ],
])("%s is told the same on both sides", async (_, given, ended) => {
  const mine = await ours(given)
  expect(mine).toEqual(theirs(given))
  expect(mine.row).toMatchObject(ended)
  expect([mine.shown.length, mine.sent.length]).toEqual([1, 1])
})
