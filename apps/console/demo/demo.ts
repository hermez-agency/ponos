/**
 * A console to work on the interface with: the built one, on a board made up.
 *
 *     pnpm run demo [port]                              # from the root, once built: 8791, token "demo"
 *     pnpm --filter @ponos/console run dev:demo         # the pages, hot reloaded, on that console
 *
 * A page drawn against the board of the browser tests is drawn empty: it holds one ticket per
 * gesture to check. This one is cut to be looked at — eight projects, sixty-odd tickets in every
 * column, six weeks of sessions, costs, stops of every family, recurrences, goals, ideas, a bell,
 * conversations — and is what the captures of the site, the README and the guide show.
 *
 * **It does not share data with `e2e/console.ts`, only the harness** (`e2e/workbench.ts`). Making
 * the demo richer must never move a test, and a test must never be what the demo is made of.
 *
 * **Deterministic, and dated from now.** Every identifier comes from a hash of its name and every
 * choice from one generator seeded here, so two starts write the same board; every date is a
 * number of days before the moment of the start, so the board never looks old.
 *
 * **Nothing is real, and nothing leaves the machine**: the state lives in a temporary directory,
 * removed when the console stops, and the `claude`, `gh` and `systemctl` first in the PATH answer
 * for themselves. Its words are in `board.json`; the order of its tickets is the order the
 * generator draws in: change it and the whole board is another one.
 */

import { createHash } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describeEvent, type IdeaKind, nextOccurrence, type StreamEvent } from "@ponos/core"
import { bellOf, decideIdea, keepCi, recordIdeas, recordOutcome, ringBell, Run, saveChat, stamp, writeIdea } from "@ponos/db"

import { openBoard, said, Seed, stage, tool } from "../e2e/workbench.ts"
import words from "./board.json" with { type: "json" }
import { serveUntilStopped } from "./serve.ts"
import { openStage } from "./stage.ts"

export const TOKEN = "demo"
const PORT = 8791
const SEED = 20261022
const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000]
const NOW = Math.floor(Date.now() / 1000) * 1000

type ProjectKey = keyof typeof words.projects
type Model = keyof typeof words.models
interface Stop {
  category: string
  why: string
  ask: string
  options: string
}
const STOPS: Readonly<Record<string, Stop>> = words.stops

/** Every choice of the board, from one seed. */
class Draw {
  #state = SEED

  /** From 0 up to, not including, 1 (mulberry32). */
  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) | 0
    let mixed = Math.imul(this.#state ^ (this.#state >>> 15), 1 | this.#state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }

  between(low: number, high: number): number {
    return low + this.next() * (high - low)
  }

  /** Both ends included. */
  whole(low: number, high: number): number {
    return Math.floor(this.between(low, high + 1))
  }

  one<T>(from: readonly T[]): T {
    return from[this.whole(0, from.length - 1)] as T
  }

  some<T>(from: readonly T[], count: number): T[] {
    const left = [...from]
    return Array.from({ length: count }, () => left.splice(this.whole(0, left.length - 1), 1)[0] as T)
  }
}

interface Session {
  start: number
  /** Null while it works. */
  end: number | null
  status: string
  code: string
  cost: number
  steps: number
}

interface Ticket {
  id: string
  project: ProjectKey
  title: string
  kind: string
  subtype: string
  status: string
  /** The block code of a ticket that stopped, or `ci:<state>` for a pull request in review. */
  flag: string
  model: Model
  cost: number | null
  minutes: number | null
  pull: string
  created: number
  edited: number
  closed: number | null
  runs: Session[]
}

/** Thirty-two hexadecimal characters, the same for the same name at every start. */
const ident = (kind: string, name: string): string => createHash("md5").update(`demo/${kind}/${name}`).digest("hex")
const ago = (days: number): number => NOW - days * DAY
const at = (moment: number): string => stamp(new Date(moment))
const round = (value: number, digits: number): number => Number(value.toFixed(digits))
const bullets = (items: readonly string[]): string => items.map((item) => `- ${item}`).join("\n")
/** A branch name somebody can read, from a title somebody wrote. */
const branchOf = ({ title }: Ticket): string =>
  `ticket/${title.normalize("NFKD").replace(/[^\p{ASCII}]/gu, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 30)}`

/** The text of a ticket: a line, a page, or several screens. */
function brief(draw: Draw, title: string, size: string): string {
  if (size === "short") return `${title}. Keep the change small, and follow the conventions of the code around it.`
  const context = draw.some(words.context, 5)
  const long = size === "long"
  return [
    context.slice(0, 2).join(" "),
    ...(long ? [`## Background\n\n${context.slice(2).join("\n\n")}`] : []),
    `## What to do\n\n${bullets(draw.some(words.tasks, 4))}`,
    ...(long ? [`## Notes\n\n${words.notes}`] : []),
    `## Done when\n\n${bullets(draw.some(words.doneWhen, 3))}`,
    ...(long ? [`## Out of scope\n\n${bullets(draw.some(words.tasks, 3))}`] : []),
  ].join("\n\n")
}

/** How many days ago a ticket of each status was written. */
const AGES: Readonly<Record<string, readonly [number, number]>> = {
  draft: [1, 20],
  ready: [0.3, 6],
  progress: [0.1, 1],
  review: [0.3, 4],
  validated: [0.5, 3],
  done: [2, 40],
  blocked: [1, 12],
  cancelled: [8, 25],
}
const UNTOUCHED = ["draft", "ready", "cancelled"]

/** The board's tickets, each with a life: when it was written, taken, closed, and what it cost. */
function ticketsOf(draw: Draw): Ticket[] {
  // Those the recurrences were born of, done week after week, come last: every how many days,
  // and the occurrence counted back from the last one.
  const born = words.recurring.flatMap(({ name, count, ...rest }) =>
    Array.from({ length: count }, (_, done) => {
      const every = name.includes("Monthly") ? 30 : 7
      return { ...rest, title: `${name} #${done + 1}`, status: "done", flag: "recurring", every, back: count - done }
    }),
  )
  const rows = [...words.tickets.map((row) => ({ ...row, every: 0, back: 0 })), ...born]
  return rows.map(({ every, back, ...row }) => {
    const { title, status, subtype } = row
    const project = row.project as ProjectKey
    const dice = draw.next()
    let model: Model = dice < 0.6 ? "sonnet" : dice < 0.85 ? "opus" : "haiku"
    if (["Docs", "Chore"].includes(subtype)) model = "haiku"
    if (["Sécurité", "Refactor"].includes(subtype)) model = "opus"
    const [youngest, oldest] = AGES[status] ?? [1, 1]
    const created = every ? ago(every * back - draw.between(0, 0.3)) : ago(draw.between(youngest, oldest))
    const ticket: Ticket = {
      ...row, id: ident("ticket", title), project, model, created,
      cost: null, minutes: null, pull: "", edited: created, closed: null, runs: [],
    }
    if (UNTOUCHED.includes(status)) return ticket
    ticket.cost = round(model === "haiku" ? draw.between(0.4, 3) : draw.between(1, 9), 2)
    ticket.minutes = round(draw.between(4, 55), 1)
    const { repository } = words.projects[project]
    if (["review", "validated", "done"].includes(status) && repository) {
      ticket.pull = `https://github.com/${repository}/pull/${draw.whole(20, 480)}`
    }
    if (status === "done") {
      const worked = every ? draw.between(1, 6) * HOUR : draw.between(0.2, 4) * DAY
      ticket.closed = Math.min(created + worked, ago(0.05))
      ticket.edited = ticket.closed
    } else {
      const edited = created + draw.between(0.02, 1.5) * DAY
      ticket.edited = edited > NOW ? NOW - draw.whole(2, 50) * MINUTE : edited
    }
    return ticket
  })
}

/** The board: projects, agents, goals, tickets, comments and recurrences. */
function boardOf(seed: Seed, draw: Draw, tickets: readonly Ticket[]): void {
  seed.ledger.pages.setContext(
    "We are a small agency. Write plainly, in the language of the ticket, and say what you could not check.\n\n" +
      "Pull requests are small and say why. Nothing is merged on a red build.\n",
  )
  for (const [key, { name, icon, repository, about }] of Object.entries(words.projects)) {
    const page = { id: ident("project", key), title: name, icon, ...(repository && { Repository: repository }) }
    seed.write("projects", page, `${about}\n\n## Conventions\n\n${bullets(words.tasks.slice(0, 3))}`)
  }
  for (const [key, { name, model, role }] of Object.entries(words.agents)) {
    seed.write("agents", { id: ident("agent", key), title: name, Model: model }, role)
  }
  const served = new Map<string, string>()
  for (const goal of words.goals) {
    const id = ident("goal", goal.key)
    const page = {
      id, title: goal.name, Description: goal.about, Critère: goal.criterion, Statut: goal.status, Priorité: goal.priority,
      Projets: goal.projects.map((project) => ident("project", project)),
      ...(goal.due !== null && { Échéance: at(ago(-goal.due)).slice(0, 10) }),
    }
    seed.write("goals", page, goal.about)
    for (const title of goal.tickets) served.set(title, id)
  }
  for (const [number, ticket] of tickets.entries()) {
    const { id, title, status, project } = ticket
    const goal = served.get(title)
    const page = {
      id, title, created: at(ticket.created), edited: at(ticket.edited), statut: status,
      Project: [ident("project", project)],
      Type: ticket.kind,
      Priorité: draw.one([10, 25, 40, 50, 60, 75, 90, 95]),
      Model: ticket.model,
      ...(ticket.subtype && { "Sous-type": ticket.subtype }),
      ...(ticket.cost !== null && { Cost: ticket.cost, Duration: ticket.minutes }),
      ...(ticket.pull && { "Pull Request": ticket.pull }),
      ...(number % 7 === 3 && status !== "progress" && { Agent: [ident("agent", draw.one(Object.keys(words.agents)))] }),
      ...(status === "progress" && { Progress: `Editing ${draw.one(words.files[project])}` }),
      ...(status === "blocked" && { Blocage: ticket.flag }),
      ...(status === "ready" && number % 3 === 0 && { Scheduled: at(ago(-0.2)) }),
      ...(title === "Dark mode for the statistics page" && { "Waiting for credit": true }),
      ...(goal && { Objectif: [goal] }),
    }
    const size = ["short", "medium", "long", "medium"][number % 4] ?? "medium"
    const report = reportOf(draw, ticket)
    seed.write("tickets", page, ticket.flag === "ticket.empty" ? "" : brief(draw, title, size))
    if (report) seed.say(id, report, { at: at(ticket.edited) })
  }
  for (const { name, project, cadence, at: hour, day, active, kind, subtype, model, brief: text } of words.schedules) {
    // Next from the rule itself, and the last one an occurrence before it.
    const next = nextOccurrence({ cadence, at: hour, day }, new Date(NOW))
    if (!next) throw new Error(`“${name}” has no next occurrence`)
    const gap = { Hourly: 1 / 24, Daily: 1, Weekly: 7, Monthly: 30 }[cadence] ?? 1
    const born = tickets.findLast((ticket) => ticket.flag === "recurring" && ticket.title.startsWith(name))
    const page = {
      id: ident("schedule", name), title: name, Cadence: cadence, At: hour, Active: active, Type: kind, Model: model,
      Priorité: 50, Project: [ident("project", project)], Next: stamp(next), Last: at(ago(gap * draw.between(0.2, 0.9))),
      ...(day && { Day: day }), ...(subtype && { "Sous-type": subtype }), ...(born && { "Last ticket": [born.id] }),
    }
    seed.write("schedules", page, text)
  }
}

/** What Ponos wrote on the ticket when it stopped, or when it handed the work over. */
function reportOf(draw: Draw, ticket: Ticket): string {
  const stop = ticket.status === "blocked" && STOPS[ticket.flag]
  if (stop) {
    const command = ticket.flag === "access.sudo" ? "`sudo systemctl enable --now brevo-webhook`" : ""
    const head = [`🙋 Stuck — branch \`${branchOf(ticket)}\` ready`, `${stop.category}: ${stop.why}`]
    return [...head, stop.ask, stop.options, command].filter(Boolean).join("\n")
  }
  if (ticket.pull) {
    const number = ticket.pull.split("/").at(-1)
    const left = ticket.status === "review" ? draw.some(words.caveats, draw.one([0, 1, 2, 2])) : []
    return [
      `✅ To review — PR #${number} · ${draw.whole(1, 6)} commits · ${Math.round(ticket.minutes ?? 0)} minutes`,
      draw.one(words.summaries),
      ticket.pull,
      ...left.map((caveat) => `To check: ${caveat}`),
    ].join("\n")
  }
  if (ticket.status !== "review") return ""
  return "✅ To review\nThe text is on the page, ready to read.\nTo check: the tone of the second paragraph"
}

/** The sessions each ticket went through, as the journal and the history will tell them. */
function runsOf(draw: Draw, tickets: readonly Ticket[]): void {
  for (const ticket of tickets) {
    if (UNTOUCHED.includes(ticket.status)) continue
    const attempts = ticket.status === "done" && draw.next() < 0.25 ? 2 : 1
    const length = ((ticket.minutes ?? 10) / attempts) * MINUTE
    const [steps, cost] = [() => draw.whole(5, 12), round((ticket.cost ?? 1) / attempts, 3)]
    const end = ticket.closed ?? ticket.edited
    if (attempts > 1) {
      const stopped = end - draw.between(2, 20) * HOUR
      ticket.runs.push({ start: stopped - length, end: stopped, status: "blocked", code: draw.one(words.pastStops), cost, steps: steps() })
    }
    if (ticket.status === "progress") {
      ticket.runs.push({ start: NOW - draw.whole(6, 14) * MINUTE, end: null, status: "", code: "", cost, steps: steps() })
      continue
    }
    const blocked = ticket.status === "blocked"
    // A crash and a question are one status on the board, two outcomes in the history.
    const status = ticket.flag === "runner.crashed" ? "failed" : blocked ? "blocked" : "done"
    ticket.runs.push({ start: end - length, end, status, code: blocked ? ticket.flag : "", cost, steps: steps() })
  }
}

/** The runner's history: one line per session, and one per closing, with what it cost. */
function historyOf({ board }: Seed, draw: Draw, tickets: readonly Ticket[]): void {
  for (const ticket of tickets) {
    const about = { ticket: ticket.title, id: ticket.id, project: words.projects[ticket.project].name }
    for (const run of ticket.runs) {
      if (run.end === null) continue
      const came = run.code
        ? { code: run.code, reason: STOPS[run.code]?.why ?? "the session stopped" }
        : ticket.pull
          ? { pull_request: ticket.pull, branch: branchOf(ticket), commits: draw.whole(1, 6) }
          : ticket.kind !== "Code" && { kind: ticket.kind === "Publication" ? "publication" : "document" }
      const seconds = round((run.end - run.start) / 1000, 1)
      recordOutcome(board, { at: at(run.end), ...about, status: run.status, seconds, cost_usd: run.cost, ...came })
    }
    if (ticket.closed === null) continue
    const merged = ticket.pull && { kind: "delivery", merged: ticket.pull }
    recordOutcome(board, { at: at(ticket.closed), ...about, status: "done", ...merged })
  }
}

/** Each run in the local journal: its steps, dated through the run, and its end. */
function journalOf(seed: Seed, draw: Draw, tickets: readonly Ticket[]): void {
  for (const ticket of tickets) {
    for (const session of ticket.runs) {
      const project = words.projects[ticket.project].name
      const drawn = ident("session", `${ticket.title}/${ticket.runs.indexOf(session)}`).slice(0, 24)
      const given = { ticket: ticket.id, title: ticket.title, kind: ticket.kind, project, session: drawn, model: ticket.model, chosen: draw.next() < 0.5 }
      const run = Run.start(seed.board, given, { describe: describeEvent })
      const files = words.files[ticket.project]
      const step = (number: number): StreamEvent => {
        const path = files[number % files.length]
        if (number % 4 === 0) return tool("Read", { file_path: path })
        if (number % 4 === 1) return tool("Grep", { pattern: draw.one(["TODO", "export", "def ", "props"]) })
        if (number % 4 === 2) return tool("Edit", { file_path: path })
        return tool("Bash", { command: words.commands[ticket.project] })
      }
      run.event({ type: "system", subtype: "init", model: words.models[ticket.model] })
      run.event(said("I read the brief and the code it points at, then started."))
      for (let number = 0; number < session.steps; number += 1) run.event(step(number))
      if (session.status === "failed") {
        run.event({ type: "user", message: { content: [{ type: "tool_result", is_error: true, content: "Killed" }] } })
      }
      run.event(said(`That is ${ticket.title.toLowerCase()}, as far as I can take it.`))
      run.event({ type: "result", total_cost_usd: session.cost })
      const { start, end } = session
      if (end !== null) run.end(session.status, { reason: session.code || ticket.pull, code: session.code })
      const span = ((end ?? NOW) - start) / (session.steps + 4)
      seed.redate("UPDATE runs SET started_at = ?, ended_at = ? WHERE id = ?", at(start), end === null ? null : at(end), run.id)
      for (let position = 1; position <= run.position; position += 1) {
        seed.redate("UPDATE steps SET at = ? WHERE run = ? AND position = ?", at(start + span * position), run.id, position)
      }
    }
  }
}

/** What the runner last read of the checks of each pull request in review. */
function checksOf({ board }: Seed, tickets: readonly Ticket[]): void {
  const buckets: Readonly<Record<string, readonly string[]>> = {
    "ci:passed": ["pass", "pass", "skipping"],
    "ci:failed": ["pass", "fail", "pending"],
    "ci:pending": ["pass", "pending"],
  }
  const now = Date.now() / 1000
  for (const { id, title, flag, pull } of tickets) {
    const found = buckets[flag]
    if (!found || !pull) continue
    const checks = found.map((bucket, number) => ({ name: ["lint", "test", "build"][number] ?? "", bucket, link: `${pull}/checks` }))
    keepCi(board, id, { url: pull, head: ident("head", title).slice(0, 7), state: flag.slice(3), checks, since: now, asked: now })
  }
}

/** The bell: what rang for the tickets that wait on you, and what you have read since. */
function rung(seed: Seed, tickets: readonly Ticket[]): void {
  const ring = (kind: Parameters<typeof ringBell>[1], ticket: Ticket, days: number, read: boolean) => {
    ringBell(seed.board, kind, ticket.id, ticket.title)
    seed.redate("UPDATE notifications SET at = ?, read_at = ? WHERE ticket = ?", at(ago(days)), read ? at(ago(days)) : "", ticket.id)
  }
  const waiting = tickets.filter(({ status }) => status === "blocked" || status === "review")
  for (const [number, ticket] of waiting.entries()) {
    const verdict = ticket.flag === "runner.crashed" ? "failed" : ticket.status
    const kind = ticket.flag === "ci:failed" ? "ci" : bellOf(verdict, ticket.flag)
    if (kind) ring(kind, ticket, 0.03 + 0.4 * number, number >= 5)
  }
  // Older ones, read: tickets that were answered or merged since.
  const done = tickets.filter(({ status }) => status === "done").slice(0, 8)
  for (const [number, ticket] of done.entries()) ring("review", ticket, 2 + 1.7 * number, true)
}

/** The ideas deck: batches over the weeks, kept, thrown away or made into tickets. */
function ideasOf(seed: Seed, draw: Draw, tickets: readonly Ticket[]): void {
  const { board } = seed
  // The tickets an idea became are tickets of the board: the ones not yet taken.
  const open = tickets.filter(({ status }) => status === "draft" || status === "ready")
  for (const { project: key, days, rows } of words.ideas) {
    const project = key && ident("project", key)
    const proposed = rows.map(({ kind, ...row }) => ({
      ...row,
      kind: kind as IdeaKind,
      detail: {
        where: project ? "The web app." : "The workspace.",
        done: ["It works, and a test says so."],
        out: ["Anything not named above."],
        score_reason: "Worth it for the people who asked.",
      },
    }))
    const { batch, ideas } = recordIdeas(board, { project, model: "sonnet", cost: round(draw.between(0.04, 0.2), 3), ideas: proposed })
    const moved = at(ago(days))
    seed.redate("UPDATE idea_batches SET created_at = ? WHERE id = ?", moved, batch)
    seed.redate("UPDATE ideas SET created_at = ?, changed_at = ? WHERE batch = ?", moved, moved, batch)
    for (const [position, { id }] of ideas.entries()) {
      if (position % 5 === 3) decideIdea(board, id, "discarded")
      if (position % 5 === 4) decideIdea(board, id, "ticket", { ticket: open[id % open.length]?.id ?? "" })
      if (position % 5 === 2 && days > 3) decideIdea(board, id, "kept")
    }
  }
  const author = { name: "Salva", avatar: "" }
  const approve = { title: "Let a client approve a pull request by e-mail", description: "Some clients will never open GitHub." }
  writeIdea(board, { project: "", ...approve, kind: "project", category: "ux" }, author)
  const dark = { title: "Dark mode", description: "Every review asks for it.\nThe palette is already there." }
  writeIdea(board, { project: ident("project", "app"), ...dark, category: "ux" }, author)
}

/** The conversations of the Sessions page, the latest first. */
function chatsOf(seed: Seed): void {
  for (const [number, { title, model, project, days, turns }] of words.chats.entries()) {
    const moment = ago(days + 0.02 * number)
    const last = at(moment + (turns.length - 1) * 2 * MINUTE)
    const messages = turns.flatMap((turn, index) => {
      const when = at(moment + index * 2 * MINUTE)
      return [{ role: "you", text: turn.said, at: when }, { role: "workspace", text: turn.answer, at: when }]
    })
    // As the console names one: twelve digits, or it is refused as no session at all.
    const id = ident("chat", title).slice(0, 12)
    const chat = { id, title, model, project, claude: ident("claude", title), turns: turns.length, folder: "", created: at(moment), renamed: false }
    saveChat(seed.board, chat, messages)
    seed.redate("UPDATE chats SET updated = ? WHERE id = ?", last, id)
  }
}

/** The board, then the local state the console reads beside it, on a stage already set. */
export function write(seed: Seed): void {
  const draw = new Draw()
  const tickets = ticketsOf(draw)
  boardOf(seed, draw, tickets)
  runsOf(draw, tickets)
  historyOf(seed, draw, tickets)
  journalOf(seed, draw, tickets)
  checksOf(seed, tickets)
  rung(seed, tickets)
  ideasOf(seed, draw, tickets)
  chatsOf(seed)
}

/** Everything a console needs, in `here`, and this process's environment pointing at it. */
export function build(here: string): void {
  stage(here, { token: TOKEN })
  const board = openBoard()
  write(new Seed(board))
  board.close()
}

/**
 * The first connection's demonstration ticket (`src/server/setup.ts`), as it stands once played:
 * its answer back, in Done. The setup page reads it from the board.
 */
function writePlayed(seed: Seed): string {
  const id = ident("ticket", "played")
  const title = "Say hello — Ponos demonstration ticket"
  seed.write("tickets", { id, title, statut: "done", Type: "Rédaction" }, "In a few lines, introduce yourself.")
  return id
}

/** This board on a stage of its own, for the scripts that photograph it: its tickets by their title. */
export function demoStage(here: string, { port, played = false }: { port: number; played?: boolean }) {
  const fill = (seed: Seed) => {
    write(seed)
    const ids = Object.fromEntries(words.tickets.map(({ title }) => [title, ident("ticket", title)]))
    return { ids, played: played ? writePlayed(seed) : "" }
  }
  return openStage(here, { port, token: TOKEN, write: fill, answers: true })
}

if (import.meta.main) {
  const port = Number(process.argv[2] ?? PORT)
  const here = mkdtempSync(join(tmpdir(), "ponos-demo-"))
  const erase = () => rmSync(here, { recursive: true, force: true })
  process.once("exit", erase)
  build(here)
  await serveUntilStopped(port, erase)
  console.log("Ponos demo: a console on made-up data — no network, nothing of yours.")
  console.log(`  open  http://127.0.0.1:${port}/?token=${TOKEN}`)
  console.log(`  dev   pnpm --filter @ponos/console run dev:demo   (the default port)`)
  console.log("  stop  Ctrl-C — the temporary state is removed")
}
